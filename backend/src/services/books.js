// Logic for the DAILY book (image 1) and the MONTHLY sheet (image 2). Finds everything by header labels.
import { norm, num, parseDMY, serial, COL, addMonths } from "./sheetmap.js";

const E = (status, message) => Object.assign(new Error(message), { status });
const L = (c) => String.fromCharCode(65 + c);
const MONTHS = ["JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE","JULY","AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"];
const T = (g, r, c) => String(g[r]?.[c] ?? "").trim();
const round = (n) => Math.round(n * 100) / 100;
const toIso = (s) => { const d = parseDMY(s); return d ? `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}` : ""; };
const ALIASES = { FEBRUARY: ["FEBRUARY", "FEBUARY"] };            // your sheet spells the title FEBUARY
const short = (iso) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y.slice(2)}`; };   // 17.11.26
const isFormula = (v) => typeof v === "string" && v.startsWith("=");

// One cell write. type: num | str | date (ISO) | formula
export function cellReq(sheetId, rowIdx, col, x) {
  let ev, fmt = false;
  if (x.type === "str") ev = { stringValue: String(x.value) };
  else if (x.type === "formula") ev = { formulaValue: x.value };
  else if (x.type === "date") { ev = { numberValue: serial(x.value) }; fmt = true; }
  else ev = { numberValue: Number(x.value) };
  return {
    updateCells: {
      start: { sheetId, rowIndex: rowIdx, columnIndex: col },
      rows: [{ values: [fmt ? { userEnteredValue: ev, userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd.mm.yy" } } } : { userEnteredValue: ev }] }],
      fields: fmt ? "userEnteredValue,userEnteredFormat.numberFormat" : "userEnteredValue",
    },
  };
}

/* ---------------- DAILY BOOK ---------------- */
export function parseDaily(g) {
  const h = g.findIndex((row) => (row || []).some((v) => norm(v) === "PARTICULARS"));
  if (h < 0) throw E(422, "Daily sheet: PARTICULARS header not found");
  const at = (n) => g[h].findIndex((v) => norm(v) === n);
  const cols = { date: at("DATE"), part: at("PARTICULARS"), rec: at("RECEIVED"), paid: at("PAID") };
  if (Object.values(cols).some((v) => v < 0)) throw E(422, "Daily sheet: DATE / PARTICULARS / RECEIVED / PAID headers not found");

  // totals row = the row above "(-)", or two rows above BOX AMOUNT
  let t = -1;
  const m = g.findIndex((_, r) => r > h && T(g, r, cols.part) === "(-)");
  if (m > 0) t = m - 1;
  else { const b = g.findIndex((_, r) => r > h && norm(T(g, r, cols.part)) === "BOXAMOUNT"); if (b > 1) t = b - 2; }
  if (t <= h) throw E(422, "Daily sheet: totals row not found");

  const rows = []; let next = null;
  for (let r = h + 1; r < t; r++) {
    const part = T(g, r, cols.part);
    if (norm(part) === "BF") continue;                      // B/F row stays untouched
    const rec = num(T(g, r, cols.rec)), paid = num(T(g, r, cols.paid));
    if (!part && !rec && !paid) { if (next === null) next = r; continue; }
    rows.push({ row: r + 1, date: T(g, r, cols.date), particulars: part, received: rec, paid });
  }
  const amt = (label) => { const r = g.findIndex((_, i) => i > h && norm(T(g, i, cols.part)) === label); return r < 0 ? 0 : num(T(g, r, cols.rec)); };
  return { h, t, cols, rows, next, box: amt("BOXAMOUNT"), bag: amt("BAGAMOUNT"), ac: amt("ACAMOUNT") };
}

export function dailySummary(p) {
  const received = round(p.rows.reduce((s, x) => s + x.received, 0)), paid = round(p.rows.reduce((s, x) => s + x.paid, 0));
  return { exists: true, rows: p.rows, totals: { received, paid, net: round(received - paid) }, box: p.box, bag: p.bag, ac: p.ac };
}

export function dailyRequests(sheetId, p, e) {
  const reqs = [], c = p.cols;
  let row = p.next;
  if (row === null) {                                        // page is full: add a row just above the totals row
    row = p.t;
    reqs.push({ insertDimension: { range: { sheetId, dimension: "ROWS", startIndex: p.t, endIndex: p.t + 1 }, inheritFromBefore: true } });
    for (const col of [c.rec, c.paid])                       // re-write the totals so they include the new row
      reqs.push(cellReq(sheetId, p.t + 1, col, { type: "formula", value: `=SUM(${L(col)}${p.h + 2}:${L(col)}${p.t + 1})` }));
  }
  reqs.push(cellReq(sheetId, row, c.date, { type: "date", value: e.date }));
  reqs.push(cellReq(sheetId, row, c.part, { type: "str", value: e.particulars }));
  if (e.received) reqs.push(cellReq(sheetId, row, c.rec, { type: "num", value: e.received }));
  if (e.paid) reqs.push(cellReq(sheetId, row, c.paid, { type: "num", value: e.paid }));
  return { requests: reqs, row: row + 1 };
}

/* ---------------- MONTHLY SHEET ---------------- */
export function parseMonth(g, monthIdx, iso) {
  const name = MONTHS[monthIdx], names = ALIASES[name] || [name];
  let r0 = -1;
  for (let r = 0; r < g.length && r0 < 0; r++) for (let c = 0; c < 8; c++) if (names.includes(norm(g[r]?.[c]))) { r0 = r; break; }
  if (r0 < 0) throw E(404, `No "${name}" block in this year's tab of the monthly sheet. Copy last month's block and rename its title to ${name}.`);
  let h = -1;
  for (let r = r0; r < Math.min(g.length, r0 + 6); r++) if ((g[r] || []).some((v) => norm(v) === "SNO")) { h = r; break; }
  if (h < 0) throw E(422, `The ${name} block has no S.NO header row`);
  const at = (n) => g[h].findIndex((v) => norm(v) === n);
  const cols = { sno: at("SNO"), date: at("DATE"), asal: at("ASAL"), vatti: at("VATTI"), total: at("TOTAL") };
  if (Object.values(cols).some((v) => v < 0)) throw E(422, "Monthly block: S.NO / DATE / ASAL / VATTI / TOTAL headers not found");
  let t = -1;
  for (let r = h + 1; r < g.length; r++) if ((g[r] || []).slice(0, cols.asal).some((v) => norm(v) === "TOTAL")) { t = r; break; }
  if (t < 0) throw E(422, `The ${name} block has no TOTAL row`);

  const empty = (r) => !T(g, r, cols.date) && !T(g, r, cols.asal) && !T(g, r, cols.vatti);
  const end = t - 1 > h && empty(t - 1) ? t - 2 : t - 1;     // keep a blank spacer row above TOTAL out of the entry area
  const rows = []; let match = null, lastFilled = h, lastIso = "";
  for (let r = h + 1; r <= end; r++) {
    if (empty(r)) continue;
    lastFilled = r;
    const x = { r, sno: T(g, r, cols.sno), date: T(g, r, cols.date), iso: toIso(T(g, r, cols.date)),
      asal: num(T(g, r, cols.asal)), vatti: num(T(g, r, cols.vatti)), total: num(T(g, r, cols.total)) };
    rows.push(x);
    if (x.iso > lastIso) lastIso = x.iso;
    if (iso && x.iso === iso) match = r;
  }
  return { name, h, t, end, cols, rows, match, lastIso, empty: lastFilled + 1 <= end ? lastFilled + 1 : null };
}

export function monthlySummary(b) {
  const asal = round(b.rows.reduce((s, x) => s + x.asal, 0)), vatti = round(b.rows.reduce((s, x) => s + x.vatti, 0));
  return { month: b.name, rows: b.rows.map(({ sno, date, asal, vatti, total }) => ({ sno, date, asal, vatti, total })), totals: { asal, vatti, total: round(asal + vatti) } };
}

// g = formatted values, f = formulas (same range)
export function monthlyRequests(sheetId, b, g, f, iso, asal, vatti) {
  const reqs = [], c = b.cols, isNew = b.match === null;
  if (isNew && b.lastIso && iso < b.lastIso) throw E(409, `${short(iso)} has no row in ${b.name} but later dates exist. Add that date's row by hand first.`);
  let row = isNew ? b.empty : b.match, inserted = false;
  if (row === null) {                                        // month block is full: insert a row, then fix the TOTAL formulas
    inserted = true; row = b.end + 1;
    reqs.push({ insertDimension: { range: { sheetId, dimension: "ROWS", startIndex: row, endIndex: row + 1 }, inheritFromBefore: true } });
    for (const col of [c.asal, c.vatti, c.total])
      reqs.push(cellReq(sheetId, b.t + 1, col, { type: "formula", value: `=SUM(${L(col)}${b.h + 2}:${L(col)}${b.t + 1})` }));
  }
  const gr = inserted ? [] : g[row] || [], fr = inserted ? [] : f[row] || [];
  const add = (col, x) => isFormula(fr[col]) ? { type: "formula", value: `${fr[col]}+${x}` } : { type: "num", value: round(num(gr[col]) + x) };

  if (isNew) {
    reqs.push(cellReq(sheetId, row, c.date, { type: "str", value: short(iso) }));   // your dates are text like 17.11.26
    if (!String(gr[c.sno] ?? "").trim()) reqs.push(cellReq(sheetId, row, c.sno, { type: "num", value: row - b.h }));
  }
  if (asal || isNew) reqs.push(cellReq(sheetId, row, c.asal, add(c.asal, asal)));
  if (vatti || isNew) reqs.push(cellReq(sheetId, row, c.vatti, add(c.vatti, vatti)));
  // TOTAL = ASAL + VATTI as a formula, like the rest of your sheet (left alone if the row already has one)
  if (!isFormula(fr[c.total])) reqs.push(cellReq(sheetId, row, c.total, { type: "formula", value: `=SUM(${L(c.asal)}${row + 1}:${L(c.vatti)}${row + 1})` }));
  return { requests: reqs, row: row + 1 };
}

/* ---------------- REMOVING AN ENTRY (undo of a saved payment) ---------------- */
export const clearReq = (sheetId, rowIdx, col) => ({
  updateCells: { range: { sheetId, startRowIndex: rowIdx, endRowIndex: rowIdx + 1, startColumnIndex: col, endColumnIndex: col + 1 }, fields: "userEnteredValue" },
});

// HP sheet: empty the payment row again (S.NO and the CASH default stay, like a fresh row)
export function hpClearRequests(sheetId, c, last) {
  const r = last.row - 1;
  const reqs = [{ updateCells: { range: { sheetId, startRowIndex: r, endRowIndex: r + 1, startColumnIndex: COL.dueAmt, endColumnIndex: COL.pen + 1 }, fields: "userEnteredValue" } }];
  const hd = parseDMY(c.hpDate), dd = parseDMY(last.dueDate);
  const dueIso = dd ? `${dd.y}-${String(dd.m).padStart(2, "0")}-${String(dd.d).padStart(2, "0")}` : "";
  if (hd && dd && dueIso === addMonths(hd, Number(last.sno))) reqs.push(clearReq(sheetId, r, COL.due));   // the due date the app wrote
  reqs.push(Number(last.sno) <= 10 ? cellReq(sheetId, r, COL.mode, { type: "str", value: "CASH" }) : clearReq(sheetId, r, COL.mode));
  return reqs;
}

// Asal & vatti sheet: take the payment's asal / vatti out of the day's row. An emptied row goes back to a blank spare row.
export function monthlyRemoveRequests(sheetId, b, g, f, iso, asal, vatti) {
  if (b.match === null) return null;
  const row = b.match, c = b.cols, gr = g[row] || [], fr = f[row] || [];
  const na = round(Math.max(0, num(gr[c.asal]) - asal)), nv = round(Math.max(0, num(gr[c.vatti]) - vatti));
  const reqs = [];
  if (na === 0 && nv === 0) for (const col of [c.date, c.asal, c.vatti]) reqs.push(clearReq(sheetId, row, col));
  else {
    const sub = (col, x, v) => (isFormula(fr[col]) ? { type: "formula", value: `${fr[col]}-${x}` } : { type: "num", value: v });
    reqs.push(cellReq(sheetId, row, c.asal, sub(c.asal, asal, na)));
    reqs.push(cellReq(sheetId, row, c.vatti, sub(c.vatti, vatti, nv)));
  }
  return { requests: reqs, row: row + 1 };
}