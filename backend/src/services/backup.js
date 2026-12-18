import JSZip from "jszip";

const safeName = (s) =>
  String(s || "sheet")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80) || "sheet";

export async function collectBackupTargets({ listFiles, env }) {
  const seen = new Set();
  const targets = [];

  const addTarget = (spreadsheetId, category, fallbackName) => {
    if (!spreadsheetId || seen.has(spreadsheetId)) return;
    seen.add(spreadsheetId);
    targets.push({ spreadsheetId, category, name: fallbackName });
  };

  addTarget(env.DAILY_ID, "Daily_Accounts", "Daily_Accounts");
  addTarget(env.MONTHLY_ID, "Monthly_Asal_Vatti", "Monthly_Asal_Vatti");
  addTarget(env.MONTHLY_ACCOUNTS_ID, "Monthly_Accounts", "Monthly_Accounts");
  addTarget(env.DOCFEE_ID, "Document_Fees", "Document_Fees");
  addTarget(env.LATEFEE_ID, "Late_Fees", "Late_Fees");
  addTarget(env.DL_ID, "DL_Details", "DL_Details");
  addTarget(env.DL_INTEREST_ID, "DL_Interest", "DL_Interest");
  addTarget(env.ID, "HP_Sheets", "HP_Master");

  if (env.FOLDER) {
    const files = await listFiles();
    for (const f of files) {
      addTarget(f.id, "HP_Sheets", f.name || `HP_${f.id}`);
    }
  }

  return targets;
}

export async function exportFullBackupZip({ drive, sheets, retry, targets }) {
  const zip = new JSZip();
  const manifest = {
    app: "SKMT Finance",
    version: 1,
    exportedAt: new Date().toISOString(),
    workbooks: [],
    errors: [],
  };

  for (const t of targets) {
    try {
      // 1) Read metadata & all tab values (with formulas preserved)
      const meta = await retry(() =>
        sheets.spreadsheets.get({
          spreadsheetId: t.spreadsheetId,
          fields: "properties.title,sheets.properties(sheetId,title)",
        })
      );
      const bookTitle = meta.data.properties?.title || t.name;
      const tabProps = (meta.data.sheets || []).map((s) => s.properties);
      const ranges = tabProps.map((p) => `'${p.title.replace(/'/g, "''")}'`);

      let valueRanges = [];
      if (ranges.length > 0) {
        const vrRes = await retry(() =>
          sheets.spreadsheets.values.batchGet({
            spreadsheetId: t.spreadsheetId,
            ranges,
            valueRenderOption: "FORMULA",
          })
        );
        valueRanges = vrRes.data.valueRanges || [];
      }

      const tabsData = tabProps.map((p, idx) => ({
        title: p.title,
        sheetId: p.sheetId,
        values: valueRanges[idx]?.values || [],
      }));

      const dataPath = `data/${t.spreadsheetId}.json`;
      zip.file(
        dataPath,
        JSON.stringify(
          {
            spreadsheetId: t.spreadsheetId,
            category: t.category,
            name: bookTitle,
            tabs: tabsData,
          },
          null,
          2
        )
      );

      // 2) Export native Excel (.xlsx) copy for human viewing
      let excelPath = null;
      try {
        const xlsxRes = await retry(() =>
          drive.files.export(
            {
              fileId: t.spreadsheetId,
              mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            },
            { responseType: "arraybuffer" }
          )
        );
        excelPath = `excel/${t.category}/${safeName(bookTitle)}.xlsx`;
        zip.file(excelPath, Buffer.from(xlsxRes.data));
      } catch (exErr) {
        manifest.errors.push(`${bookTitle} (.xlsx export): ${exErr.message}`);
      }

      manifest.workbooks.push({
        spreadsheetId: t.spreadsheetId,
        category: t.category,
        name: bookTitle,
        tabCount: tabsData.length,
        excelPath,
        dataPath,
      });
    } catch (err) {
      manifest.errors.push(`${t.name} (${t.spreadsheetId}): ${err.message}`);
    }
  }

  zip.file("manifest.json", JSON.stringify(manifest, null, 2));
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
  return {
    buffer,
    filename: `skmt-backup-${stamp}.zip`,
    workbookCount: manifest.workbooks.length,
    errors: manifest.errors,
  };
}

export async function previewBackupZip(zipBuffer) {
  const zip = await JSZip.loadAsync(zipBuffer);
  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) {
    throw Object.assign(new Error("Invalid backup file: manifest.json not found inside ZIP."), { status: 400 });
  }
  const manifest = JSON.parse(await manifestFile.async("string"));
  if (!Array.isArray(manifest.workbooks)) {
    throw Object.assign(new Error("Invalid backup manifest format."), { status: 400 });
  }
  return {
    app: manifest.app || "SKMT Finance",
    version: manifest.version || 1,
    exportedAt: manifest.exportedAt || null,
    workbooks: manifest.workbooks,
    errors: manifest.errors || [],
  };
}

export async function restoreBackupZip({ zipBuffer, spreadsheetIds, sheets, retry, clearCaches }) {
  const zip = await JSZip.loadAsync(zipBuffer);
  const manifestFile = zip.file("manifest.json");
  if (!manifestFile) {
    throw Object.assign(new Error("Invalid backup file: manifest.json not found inside ZIP."), { status: 400 });
  }
  const manifest = JSON.parse(await manifestFile.async("string"));
  const wantSet = Array.isArray(spreadsheetIds) && spreadsheetIds.length > 0 ? new Set(spreadsheetIds) : null;

  const selected = (manifest.workbooks || []).filter((w) => !wantSet || wantSet.has(w.spreadsheetId));
  if (selected.length === 0) {
    throw Object.assign(new Error("No matching workbooks selected to restore."), { status: 400 });
  }

  let restoredCount = 0;
  const warnings = [];

  for (const wb of selected) {
    const dataFile = zip.file(wb.dataPath || `data/${wb.spreadsheetId}.json`);
    if (!dataFile) {
      warnings.push(`${wb.name}: backup data file missing in ZIP`);
      continue;
    }

    try {
      const payload = JSON.parse(await dataFile.async("string"));
      const meta = await retry(() =>
        sheets.spreadsheets.get({
          spreadsheetId: wb.spreadsheetId,
          fields: "sheets.properties(sheetId,title)",
        })
      );
      const existingTabs = new Set((meta.data.sheets || []).map((s) => s.properties.title));

      // Create any missing tabs first
      const missingTabs = (payload.tabs || []).filter((t) => !existingTabs.has(t.title));
      if (missingTabs.length > 0) {
        await retry(() =>
          sheets.spreadsheets.batchUpdate({
            spreadsheetId: wb.spreadsheetId,
            requestBody: {
              requests: missingTabs.map((t) => ({ addSheet: { properties: { title: t.title } } })),
            },
          })
        );
      }

      // Clear and restore each tab's values & formulas
      for (const tab of payload.tabs || []) {
        const quoted = `'${tab.title.replace(/'/g, "''")}'`;
        await retry(() =>
          sheets.spreadsheets.values.clear({
            spreadsheetId: wb.spreadsheetId,
            range: quoted,
          })
        );
        if (Array.isArray(tab.values) && tab.values.length > 0) {
          await retry(() =>
            sheets.spreadsheets.values.update({
              spreadsheetId: wb.spreadsheetId,
              range: `${quoted}!A1`,
              valueInputOption: "USER_ENTERED",
              requestBody: { values: tab.values },
            })
          );
        }
      }
      restoredCount++;
    } catch (err) {
      warnings.push(`${wb.name}: ${err.message}`);
    }
  }

  clearCaches();
  return { restoredCount, totalSelected: selected.length, warnings };
}
