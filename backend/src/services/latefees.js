// LATE FEES workbook: one TAB per year ("2026"), month blocks stacked inside.
// Columns:  S.NO | HP | DATE (payment date, text dd.mm.yy) | BILL NO (receipt no) | NO.OF DAYS | AMOUNT | TOTAL
import { norm, num } from "./sheetmap.js";
import { cellReq } from "./books.js";
import { MONTHS } from "./accounts.js";

const E = (status, message) => Object.assign(new Error(message), { status });
const T = (g, r, c) => String(g[r]?.[c] ?? "").trim();
const L = (c) => String.fromCharCode(65 + c);
const short = (iso) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y.slice(2)}`; };   // 17.11.26
const utc = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d); };

/**
 * Late fee rule. The DUE DATE ITSELF is day 1.
 * Days 1 to 5 are free (due 12.11 -> free up to 16.11). From day 6 the fee is days x rate:
 * 17.11 = day 6 = 60, 18.11 = day 7 = 70, ... Paying before the due date costs nothing.
 */
export function lateFee(dueIso, payIso, { grace = 5, rate = 10 } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueIso || "") || !/^\d{4}-\d{2}-\d{2}$/.test(payIso || "")) {
    return { days: 0, amount: 0 };
  }
  if (payIso < dueIso) return { days: 0, amount: 0 };
  const diff = Math.round((utc(payIso) - utc(dueIso)) / 864e5);   // calendar days after the due date
  if (diff < 0) return { days: 0, amount: 0 };
  const days = diff + 1;                                          // the due date itself counts as day 1
  return { days, amount: days > grace ? days * rate : 0 };
}

export function parseLate(g, monthIdx, required = true) {
  const name = MONTHS[monthIdx], names = name === "FEBRUARY" ? ["FEBRUARY", "FEBUARY"] : [name];
  let r0 = -1;
  for (let r = 0; r < g.length && r0 < 0; r++) for (let c = 0; c < 8; c++) if (names.includes(norm(g[r]?.[c]))) { r0 = r; break; }
  if (r0 < 0) {
    if (!required) return null;
    throw E(404, `No "${name}" block in this year's tab of the late fees sheet. Copy last month's block and rename its title to ${name}.`);
  }
  let h = -1;
  for (let r = r0; r < Math.min(g.length, r0 + 6); r++) if ((g[r] || []).some((v) => norm(v) === "SNO")) { h = r; break; }
  if (h < 0) {
    if (!required) return null;
    throw E(422, `The ${name} block has no S.NO header row`);
  }
  const at = (n) => g[h].findIndex((v) => norm(v) === n);
  const cols = { sno: at("SNO"), hp: at("HP"), date: at("DATE"), bill: at("BILLNO"), days: at("NOOFDAYS"), amount: at("AMOUNT"), total: at("TOTAL") };
  if (Object.values(cols).some((v) => v < 0)) {
    if (!required) return null;
    throw E(422, "Late fees block: S.NO / HP / DATE / BILL NO / NO.OF DAYS / AMOUNT / TOTAL headers not found");
  }
  let t = -1;
  for (let r = h + 1; r < g.length; r++) if ((g[r] || []).slice(0, cols.amount).some((v) => norm(v) === "TOTAL")) { t = r; break; }
  if (t < 0) {
    if (!required) return null;
    throw E(422, `The ${name} block has no TOTAL row`);
  }

  let lastUsed = h; const byBill = new Map();
  for (let r = h + 1; r < t; r++) {
    if (!T(g, r, cols.hp) && !T(g, r, cols.bill) && !T(g, r, cols.date) && !T(g, r, cols.amount)) continue;
    lastUsed = r;
    if (T(g, r, cols.bill)) byBill.set(T(g, r, cols.bill), r);
  }
  return { name, h, t, cols, byBill, next: lastUsed + 1 < t ? lastUsed + 1 : null };   // null = block is full
}

export function lateSummary(g, b, monthIdx) {
  const name = MONTHS[monthIdx];
  if (!b) {
    return {
      month: name,
      exists: false,
      rows: [],
      totals: {
        amount: 0,
        count: 0,
        avgDays: 0,
      },
    };
  }
  const c = b.cols;
  const rows = [];
  for (let r = b.h + 1; r < b.t; r++) {
    const sno = T(g, r, c.sno);
    const hp = T(g, r, c.hp);
    const date = T(g, r, c.date);
    const bill = T(g, r, c.bill);
    const days = num(T(g, r, c.days));
    const amount = num(T(g, r, c.amount));
    const total = num(T(g, r, c.total)) || amount;
    if (!hp && !bill && !date && !amount) continue;
    rows.push({
      sno: sno || String(rows.length + 1),
      hp,
      date,
      bill,
      days,
      amount,
      total,
    });
  }
  const totalAmount = Math.round(rows.reduce((s, x) => s + x.amount, 0) * 100) / 100;
  const count = rows.length;
  const avgDays = count > 0 ? Math.round((rows.reduce((s, x) => s + x.days, 0) / count) * 10) / 10 : 0;
  return {
    month: b.name,
    exists: true,
    rows,
    totals: {
      amount: totalAmount,
      count,
      avgDays,
    },
  };
}

/** rec = { hp, bill, date (ISO), days, amount }. Returns null when this bill is already in the block. */
export function lateRequests(sheetId, g, b, rec) {
  if (b.byBill.has(String(rec.bill))) return null;
  const c = b.cols, reqs = [];
  let row = b.next, inserted = false;
  if (row === null) {                                        // block is full: add a row above TOTAL and re-sum
    inserted = true; row = b.t;
    reqs.push({ insertDimension: { range: { sheetId, dimension: "ROWS", startIndex: b.t, endIndex: b.t + 1 }, inheritFromBefore: true } });
    for (const col of [c.amount, c.total])
      reqs.push(cellReq(sheetId, b.t + 1, col, { type: "formula", value: `=SUM(${L(col)}${b.h + 2}:${L(col)}${b.t + 1})` }));
  }
  if (inserted || !T(g, row, c.sno)) reqs.push(cellReq(sheetId, row, c.sno, { type: "num", value: row - b.h }));
  reqs.push(cellReq(sheetId, row, c.hp, { type: "num", value: Number(rec.hp) }));
  reqs.push(cellReq(sheetId, row, c.date, { type: "str", value: short(rec.date) }));
  reqs.push(cellReq(sheetId, row, c.bill, /^\d+$/.test(String(rec.bill)) ? { type: "num", value: Number(rec.bill) } : { type: "str", value: String(rec.bill) }));
  reqs.push(cellReq(sheetId, row, c.days, { type: "num", value: rec.days }));
  reqs.push(cellReq(sheetId, row, c.amount, { type: "num", value: rec.amount }));
  reqs.push(cellReq(sheetId, row, c.total, { type: "num", value: rec.amount }));
  return { requests: reqs, row: row + 1 };
}

/** Remove the row of one bill: the row is deleted (totals shrink by themselves) and the S.NO below moves up by one. */
export function lateRemoveRequests(sheetId, g, b, bill) {
  const r = b.byBill.get(String(bill));
  if (r === undefined) return null;
  const reqs = [{ deleteDimension: { range: { sheetId, dimension: "ROWS", startIndex: r, endIndex: r + 1 } } }];
  for (let k = r + 1; k < b.t; k++) {
    const a = T(g, k, b.cols.sno);
    if (/^\d+$/.test(a)) reqs.push(cellReq(sheetId, k - 1, b.cols.sno, { type: "num", value: Number(a) - 1 }));
  }
  return { requests: reqs, row: r + 1 };
}