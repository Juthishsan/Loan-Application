// Logic for Daily Loan (DL DETAILS) and DL Interest (DL - INTEREST- 2025) sheets.
import { norm, num } from "./sheetmap.js";
import { cellReq, clearReq } from "./books.js";
import { MONTHS } from "./accounts.js";

const E = (status, message) => Object.assign(new Error(message), { status });
const T = (g, r, c) => String(g[r]?.[c] ?? "").trim();
const L = (c) => String.fromCharCode(65 + c);
const round = (n) => Math.round(n * 100) / 100;
const shortDate = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y.slice(2)}`;
};
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Parse user input like "8", "DL-8", "18(2)", "DL-18 (2)".
 */
export function parseDlInput(input) {
  const s = String(input ?? "").trim();
  const m = s.match(/^(?:O?DL\s*(?:NO)?[\s:.-]*)?0*(\d+)(?:\s*\(\s*(\d+)\s*\)|[-/](\d+))?$/i);
  if (!m) return null;
  const mainNo = m[1];
  const subNo = m[2] || m[3] || null;
  const label = subNo ? `${mainNo}(${subNo})` : mainNo;
  return { mainNo, subNo, label, key: label };
}

/**
 * Normalize DL identifier for matching across DL DETAILS & DL - INTEREST ("DL-18 (2)" -> "18(2)", "8" -> "8").
 */
export function dlKey(s) {
  const raw = String(s ?? "").trim().toUpperCase().replace(/^(?:O(?:LD)?\s*DL(?:\s*NO)?|DL(?:\s*NO)?)\s*[-:.]?\s*/i, "");
  const clean = raw.replace(/\s+/g, "");
  return clean.replace(/^0+(?=\d)/, "");
}

function extractPhones(val) {
  if (!val) return [];
  const parts = String(val).split(/[\s,;/\n]+/);
  const out = [];
  for (const p of parts) {
    const digits = p.replace(/\D/g, "");
    if (digits.length >= 10 && !out.includes(digits)) out.push(digits);
  }
  return out;
}

/**
 * Parses one or more DL account blocks inside a DL tab (e.g. DL-18 has two blocks side by side).
 */
export function findDlBlocks(g) {
  // Find header row(s) containing SNO
  const headers = [];
  for (let r = 0; r < Math.min(g.length, 8); r++) {
    const row = g[r] || [];
    for (let c = 0; c < row.length; c++) {
      if (norm(row[c]) === "SNO") headers.push({ h: r, baseCol: c });
    }
    if (headers.length) break;
  }
  if (!headers.length) throw E(422, "This DL sheet has no S.NO: header row");

  return headers.map(({ h, baseCol }, idx) => {
    const endCol = idx + 1 < headers.length ? headers[idx + 1].baseCol : (g[h]?.length || baseCol + 8);
    const colAt = (...names) => {
      for (let c = baseCol; c < endCol; c++) {
        if (names.includes(norm(g[h]?.[c]))) return c;
      }
      return -1;
    };

    const cols = {
      sno: colAt("SNO"),
      issueDate: colAt("ISSUEDATE"),
      amount: colAt("AMOUNT", "AMT"),
      interest: colAt("INTEREST"),
      total: colAt("TOTALAMOUNT", "TOTALAMT"),
      closedDate: colAt("CLOSEDDATE"),
      details: colAt("DLDEAILS", "DLDETAILS"),
    };
    if (cols.details < 0) cols.details = baseCol + 6;
    if (cols.issueDate < 0 || cols.amount < 0 || cols.interest < 0 || cols.total < 0 || cols.closedDate < 0) {
      throw E(422, "DL sheet columns (ISSUE DATE / AMOUNT / INTEREST / TOTAL AMOUNT / CLOSED DATE) not found");
    }

    // Parse title row(s) above header
    let titleName = "";
    let titleDlRaw = "";
    let oldDl = "";
    for (let r = 0; r < h; r++) {
      for (let c = baseCol; c < Math.min(endCol + 1, (g[r] || []).length); c++) {
        const cell = T(g, r, c);
        if (!cell) continue;
        const mn = cell.match(/NAME\s*[:\-]\s*(.+?)(?=\s{2,}DL|\s+DL\s*(?:NO)?\s*[-:]|$)/i);
        if (mn && !titleName) titleName = mn[1].trim();
        const md = cell.match(/DL\s*(?:NO)?\s*[-:]\s*0*(\d+(?:\s*\(\s*\d+\s*\))?)/i);
        if (md && !titleDlRaw) titleDlRaw = md[1].replace(/\s+/g, "");
        const mo = cell.match(/O(?:LD)?\s*DL(?:\s*NO)?\s*[-:]\s*(.+)$/i);
        if (mo && !oldDl) oldDl = mo[1].trim();
      }
    }

    // Parse DL DETAILS info box on the right
    const box = {};
    const phones = [];
    const boxStart = cols.details;
    const boxValCol = boxStart + 1;
    for (let r = h + 1; r < Math.min(g.length, h + 14); r++) {
      const lbl = norm(T(g, r, boxStart));
      const val = T(g, r, boxValCol);
      if (!lbl) {
        // Check continuation phone row (like DL-21, DL-25, DL-36)
        if (val && phones.length > 0 && /^\+?[\d\s-]{10,}$/.test(val)) {
          for (const ph of extractPhones(val)) if (!phones.includes(ph)) phones.push(ph);
        }
        continue;
      }
      if (lbl === "DLNO") box.dlNo = val;
      else if (lbl === "NAME") box.name = val;
      else if (lbl === "VEHICLENO" || lbl === "VEHNO") box.vehicleNo = val;
      else if (lbl === "ADDRESS" || lbl === "ADD") box.address = val;
      else if (lbl === "PHONENO" || lbl === "PHNO") {
        for (const ph of extractPhones(val)) if (!phones.includes(ph)) phones.push(ph);
        // Check immediate next row if blank label with phone digits
        const nextLbl = norm(T(g, r + 1, boxStart));
        const nextVal = T(g, r + 1, boxValCol);
        if (!nextLbl && nextVal) {
          for (const ph of extractPhones(nextVal)) if (!phones.includes(ph)) phones.push(ph);
        }
      } else if (lbl === "AMOUNT" || lbl === "AMT") box.baseAmount = num(val);
      else if (lbl.startsWith("REF")) box.reference = val;
    }

    // Determine clean DL number & name (prefer Title DL No over box DL No so DL-9/43/44 don't become ODL 1(xx))
    const parsedBoxDl = parseDlInput(box.dlNo);
    const parsedTitleDl = parseDlInput(titleDlRaw);
    const dlLabel = parsedTitleDl?.label || parsedBoxDl?.label || String(idx + 1);
    if (!oldDl && parsedBoxDl && parsedTitleDl && parsedBoxDl.label !== parsedTitleDl.label) {
      oldDl = box.dlNo;
    }

    const cleanStr = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
    const cleanBoxName = box.name && !/^DL\s*[-:]?\s*\d/i.test(box.name) ? cleanStr(box.name) : "";
    const name = cleanBoxName || cleanStr(titleName) || cleanStr(box.name) || "";

    // Parse transaction rows
    const entries = [];
    let lastEntryRow = h;
    let lastSno = 0;
    let blankRun = 0;
    for (let r = h + 1; r < g.length; r++) {
      const snoText = T(g, r, cols.sno);
      const issueDate = T(g, r, cols.issueDate);
      const amtText = T(g, r, cols.amount);
      const intText = T(g, r, cols.interest);
      const totText = T(g, r, cols.total);
      const closedDate = T(g, r, cols.closedDate);

      const hasData = !!(issueDate || amtText || intText || totText || closedDate);
      if (!hasData) {
        blankRun++;
        if (entries.length > 0 && blankRun >= 5) break;
        if (entries.length === 0 && blankRun >= 12) break;
        continue;
      }
      blankRun = 0;
      lastEntryRow = r;
      if (/^\d+$/.test(snoText)) lastSno = Number(snoText);
      else lastSno = Math.max(lastSno + 1, entries.length + 1);

      const amount = num(amtText);
      const interest = num(intText);
      const total = num(totText);
      const isOpen = (amount > 0 || !!issueDate) && !closedDate;

      entries.push({
        row: r + 1,
        sno: snoText || String(lastSno),
        issueDate,
        amount,
        interest,
        total,
        closedDate,
        isOpen,
      });
    }

    const nextRowIdx = lastEntryRow + 1;
    const prefilledSno = T(g, nextRowIdx, cols.sno);
    const hasPrefilledSno = /^\d+$/.test(prefilledSno);
    const nextSno = hasPrefilledSno ? Number(prefilledSno) : lastSno + 1;

    const openLoans = entries.filter((e) => e.isOpen);
    const activeBalance = round(openLoans.reduce((s, e) => s + e.amount, 0));
    const lastClosed = [...entries].reverse().find((e) => !e.isOpen && e.interest > 0) || null;
    const totalInterestPaid = round(entries.reduce((s, e) => s + (e.isOpen ? 0 : e.interest), 0));

    return {
      key: dlLabel,
      dlNo: `DL-${dlLabel}`,
      dlLabel,
      oldDl: oldDl || "",
      name,
      vehicleNo: box.vehicleNo && box.vehicleNo !== "-" ? cleanStr(box.vehicleNo) : "",
      address: box.address && box.address !== "-" ? cleanStr(box.address) : "",
      phones,
      baseAmount: box.baseAmount || 0,
      reference: box.reference && box.reference !== "-" ? cleanStr(box.reference) : "",
      entries,
      openLoans,
      activeBalance,
      totalInterestPaid,
      lastInterest: lastClosed ? lastClosed.interest : 0,
      next: {
        row: nextRowIdx + 1,
        rowIdx: nextRowIdx,
        sno: nextSno,
        hasPrefilledSno,
      },
      cols,
    };
  });
}

export function parseDlCustomer(g, requestedKey) {
  const blocks = findDlBlocks(g);
  const want = dlKey(requestedKey);
  const exact = blocks.find((b) => dlKey(b.dlLabel) === want);
  if (!exact) {
    if (blocks.length === 1 && !/\(/.test(want)) {
      // Single-account tab matched by base number
    } else {
      throw Object.assign(new Error(`DL account "${requestedKey}" not found in this sheet`), { status: 404 });
    }
  }
  const selected = exact || blocks[0];
  return {
    ...selected,
    subAccounts: blocks.map((b) => ({
      key: b.dlLabel,
      dlNo: b.dlNo,
      name: b.name,
      activeBalance: b.activeBalance,
      openCount: b.openLoans.length,
    })),
  };
}

/**
 * Build Google Sheets batchUpdate requests to close an open DL row and/or issue a new/return DL row.
 */
export function buildDlTransactionReqs(sheetId, rowCount, dl, action) {
  const reqs = [];
  const { cols } = dl;
  const { closeEntry, closeAmount, interest, returnAmount, dateIso } = action;
  const short = shortDate(dateIso);

  if (closeEntry) {
    const rIdx = closeEntry.row - 1;
    const principalUsed = closeAmount !== undefined && closeAmount !== null && closeAmount !== ""
      ? Number(closeAmount)
      : closeEntry.amount;
    if (closeAmount !== undefined && closeAmount !== null && Number(closeAmount) !== closeEntry.amount) {
      reqs.push(cellReq(sheetId, rIdx, cols.amount, { type: "num", value: principalUsed }));
    }
    reqs.push(cellReq(sheetId, rIdx, cols.interest, { type: "num", value: Number(interest) || 0 }));
    reqs.push(cellReq(sheetId, rIdx, cols.total, { type: "num", value: round(principalUsed + (Number(interest) || 0)) }));
    reqs.push(cellReq(sheetId, rIdx, cols.closedDate, { type: "str", value: short }));
  }

  if (returnAmount > 0) {
    const rIdx = dl.next.rowIdx;
    if (rIdx >= rowCount) {
      reqs.push({
        appendDimension: {
          sheetId,
          dimension: "ROWS",
          length: Math.max(10, rIdx - rowCount + 10),
        },
      });
    }
    if (!dl.next.hasPrefilledSno) {
      reqs.push(cellReq(sheetId, rIdx, cols.sno, { type: "num", value: dl.next.sno }));
    }
    reqs.push(cellReq(sheetId, rIdx, cols.issueDate, { type: "str", value: short }));
    reqs.push(cellReq(sheetId, rIdx, cols.amount, { type: "num", value: returnAmount }));
  }

  return reqs;
}

/**
 * Build batchUpdate requests to edit an existing DL row (open or closed).
 */
export function buildDlEditReqs(sheetId, dl, rowIdx, action) {
  const { cols } = dl;
  const { issueDateIso, amount, interest, closedDateIso } = action;
  const reqs = [
    cellReq(sheetId, rowIdx, cols.issueDate, { type: "str", value: shortDate(issueDateIso) }),
    cellReq(sheetId, rowIdx, cols.amount, { type: "num", value: Number(amount) || 0 }),
  ];

  if (closedDateIso) {
    const intr = Number(interest) || 0;
    const tot = round((Number(amount) || 0) + intr);
    reqs.push(cellReq(sheetId, rowIdx, cols.interest, { type: "num", value: intr }));
    reqs.push(cellReq(sheetId, rowIdx, cols.total, { type: "num", value: tot }));
    reqs.push(cellReq(sheetId, rowIdx, cols.closedDate, { type: "str", value: shortDate(closedDateIso) }));
  } else {
    for (const c of [cols.interest, cols.total, cols.closedDate]) {
      reqs.push(clearReq(sheetId, rowIdx, c));
    }
  }
  return reqs;
}

/**
 * Build batchUpdate requests to undo the latest DL row action.
 * - If latest row is OPEN: clears ISSUE DATE..CLOSED DATE (and S.NO unless prefilled inside a sequence).
 * - If latest row is CLOSED: clears INTEREST, TOTAL AMOUNT, CLOSED DATE (re-opening the loan).
 */
export function buildDlUndoReqs(sheetId, dl, lastEntry) {
  const rIdx = lastEntry.row - 1;
  const { cols } = dl;
  const reqs = [];
  if (lastEntry.isOpen) {
    const clearCols = dl.next?.hasPrefilledSno
      ? [cols.issueDate, cols.amount, cols.interest, cols.total, cols.closedDate]
      : [cols.sno, cols.issueDate, cols.amount, cols.interest, cols.total, cols.closedDate];
    for (const c of clearCols) {
      reqs.push(clearReq(sheetId, rIdx, c));
    }
  } else {
    for (const c of [cols.interest, cols.total, cols.closedDate]) {
      reqs.push(clearReq(sheetId, rIdx, c));
    }
  }
  return reqs;
}

/* ---------------- DL - INTEREST WORKBOOK ---------------- */
export function parseDlInterest(g, monthIdx) {
  const name = MONTHS[monthIdx];
  const names = name === "FEBRUARY" ? ["FEBRUARY", "FEBUARY"] : [name];
  let r0 = -1;
  for (let r = 0; r < g.length && r0 < 0; r++) {
    for (let c = 0; c < 8; c++) {
      if (names.includes(norm(g[r]?.[c]))) {
        r0 = r;
        break;
      }
    }
  }
  if (r0 < 0) throw E(404, `No "${name}" block in this year's tab of DL - INTEREST sheet.`);

  let h = -1;
  for (let r = r0; r < Math.min(g.length, r0 + 6); r++) {
    if ((g[r] || []).some((v) => norm(v) === "SNO")) {
      h = r;
      break;
    }
  }
  if (h < 0) throw E(422, `DL Interest ${name} block has no S.NO header row`);

  const at = (n) => g[h].findIndex((v) => norm(v) === n);
  const cols = { sno: at("SNO"), dl: at("DL"), name: at("NAME"), total: at("TOTAL") };
  if (cols.dl < 0 || cols.name < 0 || cols.total < 0) {
    throw E(422, `DL Interest ${name} block headers (S.NO / DL / NAME / TOTAL) not found`);
  }

  let t = -1;
  for (let r = h + 1; r < g.length; r++) {
    if ((g[r] || []).slice(0, cols.name + 1).some((v) => norm(v) === "TOTAL")) {
      t = r;
      break;
    }
  }
  if (t < 0) throw E(422, `DL Interest ${name} block has no TOTAL row`);

  const firstPayCol = cols.name + 1;
  const lastPayCol = cols.total - 1;
  const rows = [];
  let maxSno = 0;
  for (let r = h + 1; r < t; r++) {
    const s = T(g, r, cols.sno);
    const dl = T(g, r, cols.dl);
    const nm = T(g, r, cols.name);
    if (/^\d+$/.test(s)) maxSno = Math.max(maxSno, Number(s));
    if (!dl && !nm) continue;
    rows.push({ r, sno: s, dl, key: dlKey(dl), name: nm });
  }
  return { name, h, t, cols, firstPayCol, lastPayCol, rows, maxSno };
}

export function dlInterestRequests(sheetId, g, f, b, dlLabel, oldDl, name, interest) {
  const keys = [dlKey(dlLabel), oldDl ? dlKey(oldDl) : null].filter(Boolean);
  const hit = b.rows.find((x) => keys.includes(x.key));
  const reqs = [];

  if (hit) {
    const r = hit.r;
    let emptyCol = -1;
    for (let c = b.firstPayCol; c <= b.lastPayCol; c++) {
      if (!T(g, r, c)) {
        emptyCol = c;
        break;
      }
    }
    if (emptyCol < 0) {
      throw E(409, `All interest columns for DL-${dlLabel} in ${b.name} are already full`);
    }
    reqs.push(cellReq(sheetId, r, emptyCol, { type: "num", value: interest }));
    const totFormula = String(f[r]?.[b.cols.total] ?? "").trim();
    if (!totFormula.startsWith("=")) {
      reqs.push(
        cellReq(sheetId, r, b.cols.total, {
          type: "formula",
          value: `=SUM(${L(b.firstPayCol)}${r + 1}:${L(b.lastPayCol)}${r + 1})`,
        })
      );
    }
    return { requests: reqs, row: r + 1, col: emptyCol + 1 };
  }

  // Customer not listed in this month block yet: insert a row right above TOTAL
  const row = b.t;
  reqs.push({
    insertDimension: {
      range: { sheetId, dimension: "ROWS", startIndex: row, endIndex: row + 1 },
      inheritFromBefore: true,
    },
  });
  if (b.cols.sno >= 0) {
    reqs.push(cellReq(sheetId, row, b.cols.sno, { type: "num", value: b.maxSno + 1 }));
  }
  reqs.push(
    cellReq(
      sheetId,
      row,
      b.cols.dl,
      /^\d+$/.test(dlLabel) ? { type: "num", value: Number(dlLabel) } : { type: "str", value: dlLabel }
    )
  );
  reqs.push(cellReq(sheetId, row, b.cols.name, { type: "str", value: String(name || "").toUpperCase() }));
  reqs.push(cellReq(sheetId, row, b.firstPayCol, { type: "num", value: interest }));
  reqs.push(
    cellReq(sheetId, row, b.cols.total, {
      type: "formula",
      value: `=SUM(${L(b.firstPayCol)}${row + 1}:${L(b.lastPayCol)}${row + 1})`,
    })
  );
  reqs.push(
    cellReq(sheetId, b.t + 1, b.cols.total, {
      type: "formula",
      value: `=SUM(${L(b.cols.total)}${b.h + 2}:${L(b.cols.total)}${b.t + 1})`,
    })
  );
  return { requests: reqs, row: row + 1, col: b.firstPayCol + 1 };
}

export function dlInterestRemoveRequests(sheetId, g, b, dlLabel, oldDl, interest) {
  const keys = [dlKey(dlLabel), oldDl ? dlKey(oldDl) : null].filter(Boolean);
  const hit = b.rows.find((x) => keys.includes(x.key));
  if (!hit) return null;
  for (let c = b.lastPayCol; c >= b.firstPayCol; c--) {
    const val = T(g, hit.r, c);
    if (val && num(val) === Number(interest)) {
      return { requests: [clearReq(sheetId, hit.r, c)], row: hit.r + 1 };
    }
  }
  return null;
}

export const dlFormatCheck = (dlNo) => esc(dlNo);
