// DAILY ACCOUNTS workbook: one TAB per month (APRIL, MAY ...), and inside it one BLOCK per day stacked downwards.
//
// A day block (template tab "FROMT"), counted from its title row r:
//   r      title  "16.11.2026" (merged A:D)
//   r+1    header DATE | PARTICULARS | RECEIVED | PAID
//   r+2    B/F row: A "16.11.26", B "B/F", C = previous day's BOX AMOUNT
//   r+3 .. entry rows. HP receipt: A = serial no., B "HP-536 SENTHILKUMAR (3 DUE) R.3558", C = amount
//                      other lines: B description, C received or D paid
//   t      totals   C =SUM(C[B/F]:C[last]) , D =SUM(D...)
//   t+1    "(-)"    C = paid total (D of totals row)
//   t+2    BOX AMOUNT = received total - (-) | t+3 BAG AMOUNT (typed by you) | t+4 A/C AMOUNT = box - bag
import { norm, num } from "./sheetmap.js";
import { cellReq } from "./books.js";

const E = (status, message) => Object.assign(new Error(message), { status });
export const MONTHS = ["JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE","JULY","AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"];
const cell = (g, r, c) => String(g[r]?.[c] ?? "").trim();
const TPL = { start: 2, rows: 24, stride: 25 };   // template block in FROMT: rows 3..26 (0-based 2..25), 1 blank row between blocks
const dmy = (iso) => iso.split("-").reverse().join(".");                       // 2026-11-16 -> 16.11.2026
const dmyShort = (iso) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y.slice(2)}`; };  // 16.11.26

export function parseBlocks(g) {
  const blocks = [];
  for (let r = 0; r + 1 < g.length; r++) {
    if (norm(cell(g, r + 1, 1)) !== "PARTICULARS") continue;
    let minus = -1;
    for (let k = r + 3; k < Math.min(g.length, r + 400); k++) {
      if (norm(cell(g, k, 1)) === "PARTICULARS") break;           // reached the next block
      if (cell(g, k, 1) === "(-)") { minus = k; break; }
    }
    if (minus < 0) continue;
    const m = cell(g, r, 0).match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
    const b = { start: r, iso: m ? `${m[3]}-${m[2]}-${m[1]}` : null, bf: r + 2, first: r + 3, t: minus - 1, minus, box: minus + 1, bag: minus + 2, ac: minus + 3 };
    b.rows = []; let lastUsed = b.first - 1, maxSno = 0;
    for (let i = b.first; i < b.t; i++) {
      const [a, p, c, d] = [0, 1, 2, 3].map((x) => cell(g, i, x));
      if (!a && !p && !c && !d) continue;
      lastUsed = i;
      if (/^\d+$/.test(a)) maxSno = Math.max(maxSno, Number(a));
      b.rows.push({ row: i + 1, sno: a, particulars: p, received: num(c), paid: num(d) });
    }
    b.maxSno = maxSno;
    b.next = lastUsed + 1 < b.t ? lastUsed + 1 : null;             // null = block is full
    blocks.push(b);
  }
  return blocks;
}

export function summary(g, b, tab) {
  return {
    exists: true, tab, date: b.iso, bf: num(cell(g, b.bf, 2)), rows: b.rows,
    totals: { received: num(cell(g, b.t, 2)), paid: num(cell(g, b.t, 3)) },
    box: num(cell(g, b.box, 2)), bag: num(cell(g, b.bag, 2)), ac: num(cell(g, b.ac, 2)),
  };
}

// Last dated block of a month tab -> reference to its BOX AMOUNT cell (it becomes the next day's B/F)
export function lastBoxRef(g, tabTitle, sameSheet) {
  const dated = parseBlocks(g).filter((b) => b.iso);
  if (!dated.length) return null;
  const ref = `C${dated[dated.length - 1].box + 1}`;
  return sameSheet ? `=${ref}` : `='${tabTitle}'!${ref}`;
}

function dailyParticularsBgColor(entry) {
  const part = String(entry?.particulars || "").trim().toUpperCase().replace(/\s+/g, " ");
  const received = Number(entry?.received) || 0;
  const paid = Number(entry?.paid) || 0;

  // Color rules analyzed from DAILY ACCOUNTS -26 (APRIL..DECEMBER):
  // 1) DL Received -> Gold (#f1c232)
  if (/\bDL[\s-]*\d+.*\bRECEIVED\b/i.test(part) || (entry?.kind === "dl" && received > 0)) {
    return { red: 0.945, green: 0.761, blue: 0.196 };
  }
  // 2) DL Paid -> Cyan (#00ffff)
  if (/\bDL[\s-]*\d+.*\bPAID\b/i.test(part) || (entry?.kind === "dl" && paid > 0)) {
    return { red: 0, green: 1, blue: 1 };
  }
  // 3) Deposit Principal Paid (not Deposit Interest Paid) -> Cyan (#00ffff)
  if (paid > 0 && /\bDEPOSIT(?:E)?\s+PAID\b/i.test(part) && !/\bINTEREST\b/i.test(part)) {
    return { red: 0, green: 1, blue: 1 };
  }
  // 4) Vehicle Purchase / Add-Service -> Mauve (#c27ba0)
  if (/\b(VEHICLE\s+PURCHASE|ADD[\s-]*SERVICE)\b/i.test(part)) {
    return { red: 0.761, green: 0.482, blue: 0.627 };
  }
  // 5) Cheetu Cover Amount Deposit (Received) -> Bright Yellow (#ffff00)
  if (received > 0 && /\bCHEETU\s+COVER.*DEPOSIT/i.test(part)) {
    return { red: 1, green: 1, blue: 0 };
  }
  // 6) Transfer Money Fees / Money Transfer Income -> Google Blue (#4285f4)
  if (/\b(TRANSFER\s*MONEY|MONEY\s*TRANSFER)\b/i.test(part)) {
    return { red: 0.259, green: 0.522, blue: 0.957 };
  }
  // 7) Deposit Received / Vehicle Sale / Saamy Amount Received -> Bright Green (#00ff00)
  if (received > 0 && /\b(DEPOSIT(?:E)?\s+RECEIVED|VEHICLE\s+SALE|SAAMY\s+AMOUNT)\b/i.test(part)) {
    return { red: 0, green: 1, blue: 0 };
  }
  // 8) All other Paid / Expenses (Chettu Paid, Rent, Salary, EB, Flower, Deposit Interest Paid, etc.) -> Magenta (#ff00ff)
  if (entry?.kind !== "hp" && paid > 0) {
    return { red: 1, green: 0, blue: 1 };
  }
  // 9) HP / GL / Other Received -> keep template pale cream (#ffe599)
  return null;
}

/**
 * Plan the writes for one entry on one day.
 * ctx = { sheetId, rowCount, tplSheetId }.  entry = { kind: "hp"|"other", particulars, received, paid }
 * getPrevBox() -> Promise<string|null>: B/F formula for the FIRST day of a month tab (last day of the previous month)
 * The BAG AMOUNT is never written here: you enter it yourself.
 */
export async function planEntry(ctx, g, iso, entry, getPrevBox) {
  const { sheetId } = ctx, reqs = [], blocks = parseBlocks(g), dated = blocks.filter((b) => b.iso);
  let b = blocks.find((x) => x.iso === iso);

  if (!b) {                                                         // the day has no block yet: open one
    const last = dated[dated.length - 1];
    if (last && iso < last.iso) throw E(409, `There is no block for ${dmy(iso)} but later days already exist. Add that day's block by hand.`);
    const unused = blocks.find((x) => !x.iso && (!last || x.start > last.start) && !x.rows.length);
    if (unused) b = unused;
    else {                                                          // paste a fresh copy of the FROMT template below the last block
      const tail = blocks[blocks.length - 1];
      if (!tail) throw E(422, "This month tab has no day block to continue from");
      const s = tail.ac + 2;
      if (s + TPL.rows + 1 > ctx.rowCount) reqs.push({ appendDimension: { sheetId, dimension: "ROWS", length: s + TPL.rows + 5 - ctx.rowCount } });
      reqs.push({ copyPaste: {
        source: { sheetId: ctx.tplSheetId, startRowIndex: TPL.start, endRowIndex: TPL.start + TPL.rows, startColumnIndex: 0, endColumnIndex: 4 },
        destination: { sheetId, startRowIndex: s, endRowIndex: s + TPL.rows, startColumnIndex: 0, endColumnIndex: 4 }, pasteType: "PASTE_NORMAL" } });
      b = { start: s, iso: null, bf: s + 2, first: s + 3, t: s + 19, minus: s + 20, box: s + 21, bag: s + 22, ac: s + 23, rows: [], maxSno: 0, next: s + 3 };
    }
    // title, B/F date and B/F amount (= previous day's BOX AMOUNT)
    reqs.push(cellReq(sheetId, b.start, 0, { type: "str", value: dmy(iso) }));
    reqs.push(cellReq(sheetId, b.bf, 0, { type: "str", value: dmyShort(iso) }));
    const prevBox = last ? `=C${last.box + 1}` : await getPrevBox();
    if (prevBox) reqs.push(cellReq(sheetId, b.bf, 2, { type: "formula", value: prevBox }));
  }

  // where the new line goes
  let row = b.next, shift = 0;
  if (row === null) {                                               // block is full: add a row above the totals row
    row = b.t; shift = 1;
    reqs.push({ insertDimension: { range: { sheetId, dimension: "ROWS", startIndex: b.t, endIndex: b.t + 1 }, inheritFromBefore: true } });
    for (const col of [2, 3]) {
      const L = String.fromCharCode(65 + col);
      reqs.push(cellReq(sheetId, b.t + 1, col, { type: "formula", value: `=SUM(${L}${b.bf + 1}:${L}${b.t + 1})` }));
    }
  }
  if (entry.kind === "hp") reqs.push(cellReq(sheetId, row, 0, { type: "num", value: b.maxSno + 1 }));
  reqs.push(cellReq(sheetId, row, 1, { type: "str", value: entry.particulars }));
  const bg = dailyParticularsBgColor(entry);
  if (bg) {
    reqs.push({
      repeatCell: {
        range: { sheetId, startRowIndex: row, endRowIndex: row + 1, startColumnIndex: 1, endColumnIndex: 2 },
        cell: { userEnteredFormat: { backgroundColor: bg } },
        fields: "userEnteredFormat.backgroundColor",
      },
    });
  }
  if (entry.received > 0) reqs.push(cellReq(sheetId, row, 2, { type: "num", value: entry.received }));
  if (entry.paid > 0) reqs.push(cellReq(sheetId, row, 3, { type: "num", value: entry.paid }));
  // "(-)" row = paid total, kept as a formula so BOX AMOUNT is always right
  reqs.push(cellReq(sheetId, b.minus + shift, 2, { type: "formula", value: `=D${b.t + shift + 1}` }));

  return { requests: reqs, row: row + 1, serial: entry.kind === "hp" ? b.maxSno + 1 : null };
}

export async function planBag(ctx, g, iso, amount) {
  const b = parseBlocks(g).find((x) => x.iso === iso);
  if (!b) throw E(404, `No block for ${dmy(iso)} yet`);
  return { requests: [cellReq(ctx.sheetId, b.bag, 2, { type: "num", value: amount })] };
}

/**
 * Remove the HP receipt line of one payment from its day block (matched by HP no. and receipt no.).
 * The row is deleted (totals shrink by themselves) and the serial numbers of the lines below move up by one.
 */
export function planDelete(ctx, g, iso, hp, rno) {
  const b = parseBlocks(g).find((x) => x.iso === iso);
  if (!b) return null;
  const re = new RegExp(`^HP-${hp}\\s.*(^|\\s)R\\.${rno}(?!\\d)`);
  const hit = b.rows.find((r) => re.test(r.particulars));
  if (!hit) return null;
  const idx = hit.row - 1;
  const reqs = [{ deleteDimension: { range: { sheetId: ctx.sheetId, dimension: "ROWS", startIndex: idx, endIndex: idx + 1 } } }];
  if (/^\d+$/.test(hit.sno))
    for (const r of b.rows) if (r.row - 1 > idx && /^\d+$/.test(r.sno)) reqs.push(cellReq(ctx.sheetId, r.row - 2, 0, { type: "num", value: Number(r.sno) - 1 }));
  return { requests: reqs, row: hit.row };
}

/**
 * Remove a DL RECEIVED or DL PAID row from its day block in DAILY ACCOUNTS.
 */
export function planDlDelete(ctx, g, iso, dlLabel, direction, amount) {
  const b = parseBlocks(g).find((x) => x.iso === iso);
  if (!b) return null;
  const esc = String(dlLabel).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^DL-${esc}\\s+${direction}\\b`, "i");
  const hit = [...b.rows]
    .reverse()
    .find((r) => re.test(r.particulars) && Math.abs((direction === "RECEIVED" ? r.received : r.paid) - amount) < 0.01);
  if (!hit) return null;
  const idx = hit.row - 1;
  return {
    requests: [{ deleteDimension: { range: { sheetId: ctx.sheetId, dimension: "ROWS", startIndex: idx, endIndex: idx + 1 } } }],
    row: hit.row,
  };
}

/**
 * Analyze Daily Accounts grids and return the most frequently used *common, reusable*
 * manual particulars separately for Received and Paid (filtering out HP/DL/GL/AMOUNT
 * customer-specific loan lines, receipt numbers, and math breakdowns).
 */
export function collectDailyParticularsStats(grids) {
  const recCounts = new Map();
  const paidCounts = new Map();

  const isCommonTerm = (part) => {
    if (!part || part.length < 2 || part.length > 32) return false;
    if (/^(HP|DL|GL|VL|ODL)[\s-]*\d/i.test(part)) return false;
    if (/^AMOUNT\b/i.test(part)) return false;
    if (/\bDUE\b/i.test(part)) return false;
    if (/(^|\s)R\.\d+/i.test(part)) return false;
    if (/\d+\s*[+\-]\s*\d+/.test(part)) return false;
    if (/\d{3,}/.test(part)) return false;
    return true;
  };

  for (const g of grids) {
    if (!Array.isArray(g)) continue;
    for (const b of parseBlocks(g)) {
      for (const r of b.rows) {
        const part = String(r.particulars || "").trim().toUpperCase().replace(/\s+/g, " ");
        if (!isCommonTerm(part)) continue;
        if (r.received > 0) recCounts.set(part, (recCounts.get(part) || 0) + 1);
        if (r.paid > 0) paidCounts.set(part, (paidCounts.get(part) || 0) + 1);
      }
    }
  }

  const top = (map) =>
    [...map.entries()]
      .filter(([, count]) => count >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

  return {
    received: top(recCounts),
    paid: top(paidCounts),
  };
}