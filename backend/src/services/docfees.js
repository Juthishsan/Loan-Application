// Parser & writer for DOCUMENT FEES workbook (one TAB per year: "2022".."2026", month blocks stacked inside).
import { norm, num } from "./sheetmap.js";
import { MONTHS } from "./accounts.js";
import { cellReq } from "./books.js";

const E = (status, message) => Object.assign(new Error(message), { status });
const T = (g, r, c) => String(g[r]?.[c] ?? "").trim();
const L = (c) => String.fromCharCode(65 + c);
const round = (n) => Math.round(n * 100) / 100;
const shortDate = (iso) => {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y.slice(2)}`;
};

const ALIASES = {
  AUGUST: ["AUGUST", "AGUEST"],
  FEBRUARY: ["FEBRUARY", "FEBUARY"],
};

function matchMonthName(raw) {
  const n = norm(raw);
  if (!n || /^(DL|GL)\b/.test(n)) return -1;
  for (let i = 0; i < MONTHS.length; i++) {
    const names = ALIASES[MONTHS[i]] || [MONTHS[i]];
    if (names.some((name) => n === name || n.startsWith(name))) return i;
  }
  return -1;
}

function findHeaderCols(row) {
  if (!Array.isArray(row)) return null;
  const at = (n) => row.findIndex((v) => norm(v) === n);
  const dateCol = at("DATE");
  const docCol = at("DOCAMT");
  if (dateCol < 0 || docCol < 0) return null;
  return {
    sno: at("SNO"),
    date: dateCol,
    hp: at("HP"),
    rhp: at("RHP"),
    name: at("NAME"),
    dl: at("DL") >= 0 ? at("DL") : at("GL"),
    doc: docCol,
  };
}

/**
 * Parse all blocks (main HP block + any DL/GL sub-blocks) for a given monthIdx (0..11)
 * in a year tab of the Document Fees workbook.
 */
export function parseDocFeesMonth(g, monthIdx) {
  // Find all main month header starts
  const mainStarts = [];
  for (let r = 0; r < g.length; r++) {
    const row = g[r] || [];
    for (let c = 0; c < Math.min(row.length, 6); c++) {
      const mIdx = matchMonthName(row[c]);
      if (mIdx >= 0) {
        // Verify a DATE + DOC.AMT header appears within next 4 rows
        let hdr = -1;
        for (let k = r + 1; k < Math.min(g.length, r + 5); k++) {
          if (findHeaderCols(g[k])) { hdr = k; break; }
        }
        if (hdr >= 0) {
          mainStarts.push({ r, hdr, monthIdx: mIdx });
          break;
        }
      }
    }
  }

  const targetIdx = mainStarts.findIndex((m) => m.monthIdx === monthIdx);
  if (targetIdx < 0) return null;

  const start = mainStarts[targetIdx];
  const endLimit = targetIdx + 1 < mainStarts.length ? mainStarts[targetIdx + 1].r : g.length;

  // Collect main block + any sub-blocks (DL/GL) between start.r and endLimit
  const subHeaders = [];
  for (let r = start.hdr; r < endLimit; r++) {
    const cols = findHeaderCols(g[r]);
    if (cols) subHeaders.push({ h: r, cols });
  }

  let totalAmount = 0;
  let mainBlock = null;

  for (let sIdx = 0; sIdx < subHeaders.length; sIdx++) {
    const { h, cols } = subHeaders[sIdx];
    const blockEnd = sIdx + 1 < subHeaders.length ? subHeaders[sIdx + 1].h : endLimit;

    let t = -1;
    for (let r = h + 1; r < blockEnd; r++) {
      if ((g[r] || []).slice(0, cols.doc).some((v) => norm(v) === "TOTAL")) {
        t = r;
        break;
      }
    }

    const dataEnd = t >= 0 ? t : blockEnd;
    let lastUsed = h;
    let maxSno = 0;
    const rows = [];

    for (let r = h + 1; r < dataEnd; r++) {
      const snoTxt = cols.sno >= 0 ? T(g, r, cols.sno) : "";
      const dateTxt = T(g, r, cols.date);
      const hpTxt = cols.hp >= 0 ? T(g, r, cols.hp) : "";
      const nameTxt = cols.name >= 0 ? T(g, r, cols.name) : "";
      const amtTxt = T(g, r, cols.doc);
      const amt = num(amtTxt);

      if (/^\d+$/.test(snoTxt)) maxSno = Math.max(maxSno, Number(snoTxt));
      if (!dateTxt && !hpTxt && !nameTxt && !amtTxt) continue;

      lastUsed = r;
      totalAmount += amt;
      rows.push({ row: r + 1, sno: snoTxt, date: dateTxt, hp: hpTxt || nameTxt, amount: amt });
    }

    if (sIdx === 0) {
      const next = t >= 0 ? (lastUsed + 1 < t ? lastUsed + 1 : null) : lastUsed + 1;
      mainBlock = { h, t, cols, rows, next, maxSno };
    }
  }

  return {
    month: MONTHS[monthIdx],
    totalAmount: round(totalAmount),
    mainBlock,
  };
}

/**
 * Plan Google Sheets batchUpdate requests to append one Document Fee entry
 * into the main HP block of the target month.
 */
export function planDocFeeEntry(sheetId, g, monthIdx, { dateIso, hp = "-", rhp = "-", amount }) {
  const parsed = parseDocFeesMonth(g, monthIdx);
  if (!parsed || !parsed.mainBlock) {
    throw E(404, `No "${MONTHS[monthIdx]}" block found in this year's tab of Document Fees sheet.`);
  }
  const b = parsed.mainBlock;
  const c = b.cols;
  const reqs = [];

  let row = b.next;
  let inserted = false;
  if (row === null) {
    inserted = true;
    row = b.t;
    reqs.push({
      insertDimension: {
        range: { sheetId, dimension: "ROWS", startIndex: b.t, endIndex: b.t + 1 },
        inheritFromBefore: true,
      },
    });
    reqs.push(
      cellReq(sheetId, b.t + 1, c.doc, {
        type: "formula",
        value: `=SUM(${L(c.doc)}${b.h + 2}:${L(c.doc)}${b.t + 1})`,
      })
    );
  }

  if (c.sno >= 0 && (inserted || !T(g, row, c.sno))) {
    reqs.push(cellReq(sheetId, row, c.sno, { type: "num", value: (b.maxSno || b.rows.length) + 1 }));
  }
  reqs.push(cellReq(sheetId, row, c.date, { type: "str", value: shortDate(dateIso) }));
  if (c.hp >= 0) {
    const hpStr = String(hp || "-").trim();
    reqs.push(cellReq(sheetId, row, c.hp, /^\d+$/.test(hpStr) ? { type: "num", value: Number(hpStr) } : { type: "str", value: hpStr }));
  }
  if (c.rhp >= 0) {
    const rhpStr = String(rhp || "-").trim();
    reqs.push(cellReq(sheetId, row, c.rhp, /^\d+$/.test(rhpStr) ? { type: "num", value: Number(rhpStr) } : { type: "str", value: rhpStr }));
  }
  reqs.push(cellReq(sheetId, row, c.doc, { type: "num", value: Number(amount) || 0 }));

  return { requests: reqs, row: row + 1 };
}
