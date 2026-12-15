// Understands an HP sheet by its LABELS, so small layout changes won't break it.
export const norm = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const txt = (g, r, c) => String(g[r]?.[c] ?? "").trim();
export const num = (v) => { const n = parseFloat(String(v ?? "").replace(/[₹,\s]/g, "")); return Number.isNaN(n) ? 0 : n; };

// Payment table columns (0 = A). Change only if your columns move.
export const COL = { due: 1, dueAmt: 2, rno: 3, pay: 4, dflt: 5, bal: 6, pen: 7, mode: 8 };

const pad = (n) => String(n).padStart(2, "0");
export function parseDMY(s) {
  const str = String(s ?? "").trim();
  const iso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return { d: +iso[3], m: +iso[2], y: +iso[1] };
  const m = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  return m ? { d: +m[1], m: +m[2], y: +m[3] < 100 ? 2000 + +m[3] : +m[3] } : null;
}
export function addMonths(x, n) {
  const t = x.m - 1 + n, y = x.y + Math.floor(t / 12), m = ((t % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return `${y}-${pad(m + 1)}-${pad(Math.min(x.d, last))}`;
}
export const serial = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5);
};

function findLabel(g, label, from, to, occ = 0) {
  let seen = 0;
  for (let r = from; r < to; r++)
    for (let c = 8; c < (g[r]?.length || 0); c++)
      if (norm(g[r][c]) === label && seen++ === occ) return { r, c };
  return null;
}
function field(g, label, from, to, occ = 0, span = 1) {
  const at = findLabel(g, label, from, to, occ);
  if (!at) return "";
  for (let k = at.c + 1; k <= at.c + span; k++) { const v = txt(g, at.r, k); if (v) return v; }
  return "";
}
function phones(g, label, from, to, occ) {
  const at = findLabel(g, label, from, to, occ), out = [];
  if (at) for (let r = at.r - 1; r <= at.r + 1; r++) {
    const v = txt(g, r, at.c + 1).replace(/\D/g, "");
    if (v.length >= 10 && !out.includes(v)) out.push(v);
  }
  return out;
}
function title(g, re, to) {
  for (let r = 0; r < to; r++) for (let c = 0; c < (g[r]?.length || 0); c++) { const m = txt(g, r, c).match(re); if (m) return m[1].trim(); }
  return "";
}
function leftField(g, startsWith, from) {
  for (let r = from; r < g.length; r++) {
    const a = txt(g, r, 0);
    if (norm(a).startsWith(startsWith)) {
      const m = a.match(/:\s*(.+)$/);
      if (m) return m[1].trim();
      for (let c = 1; c < 8; c++) { const v = txt(g, r, c); if (v) return v; }
      return "";
    }
  }
  return "";
}

export function parseCustomer(g) {
  const h = g.findIndex((row, i) => i < 12 && norm(row?.[0]) === "SNO");
  if (h < 0) throw Object.assign(new Error("This sheet has no S.NO header row"), { status: 422 });
  let end = g.findIndex((row, i) => i > h && norm(row?.[0]).startsWith("STATUS"));
  if (end < 0) end = g.length;
  const f = (label, occ = 0, span = 1) => field(g, label, h + 1, end, occ, span);

  const o = {
    name: f("NAME") || title(g, /^NAME\s*:?\s*(.*)$/i, h),
    hpNo: title(g, /^HP\s*NO\s*:?\s*(.*)$/i, h),
    doc: title(g, /^DOC\s*[-:]?\s*(.*)$/i, h),
    address: f("ADDRESS"), landmark: f("LM", 0), work: f("WORK", 0), phones: phones(g, "PHNO", h + 1, end, 0),
    coName: f("COOBLIGANT"), coLandmark: f("LM", 1), coWork: f("WORK", 1), coPhones: phones(g, "PHNO", h + 1, end, 1),
    loanType: f("VEHICLEINTEREST"), vehicleNo: f("VEHICLENO"), model: f("MODEL"), vehicleName: f("VEHICLENAME"), colour: f("COLOUR"),
    hpAmount: num(f("HPAMOUNT")), hpDate: f("HPDATE"), months: num(f("DUEMONTH")), dueAmount: num(f("DUEAMOUNT")),
    split: f("DFAULTINTEREST"),
    status: leftField(g, "STATUS", end), closedDate: leftField(g, "ACCLOSEDDATE", end),
    summary: {
      paidLoan: num(field(g, "PAIDLOANAMOUNT", end, g.length, 0, 2)),
      receivedDefault: num(field(g, "RECEIVEDDFAULTAMOUNT", end, g.length, 0, 2)),
      balance: num(field(g, "BALANCEAMOUNT", end, g.length, 0, 2)),
    },
  };
  // "1000+360" = D.FAULT (principal part) + interest
  if (o.split.includes("+")) {
    const [a, b] = o.split.split("+");
    o.scheduled = { principal: num(a), interest: num(b) };
  } else {
    const pr = o.months ? Math.round(o.hpAmount / o.months) : 0;
    o.scheduled = { principal: pr, interest: Math.max(0, o.dueAmount - pr) };
  }

  o.payments = [];
  o.next = null;
  for (let r = h + 1; r < end; r++) {
    if (!/^\d+$/.test(txt(g, r, 0))) continue;
    const p = { row: r + 1, sno: txt(g, r, 0), dueDate: txt(g, r, COL.due), dueAmt: txt(g, r, COL.dueAmt), rno: txt(g, r, COL.rno),
      payDate: txt(g, r, COL.pay), dflt: txt(g, r, COL.dflt), balance: txt(g, r, COL.bal), penalty: txt(g, r, COL.pen), mode: txt(g, r, COL.mode) };
    if (p.payDate || p.rno) o.payments.push(p);
    else if (!o.next) o.next = { row: r + 1, sno: Number(p.sno), hasDue: !!p.dueDate, dueDate: p.dueDate };
  }
  const lastBal = [...o.payments].reverse().find((p) => p.balance);
  o.balance = lastBal ? num(lastBal.balance) : o.hpAmount;
  const hd = parseDMY(o.hpDate);
  const typed = o.next ? parseDMY(o.next.dueDate) : null;          // due date already typed in the sheet row?
  o.nextDueDate = typed ? `${typed.y}-${pad(typed.m)}-${pad(typed.d)}` : o.next && hd ? addMonths(hd, o.next.sno) : "";
  return o;
}

// Cells to write in the next empty row, similar to the sample entry (row 1)
export function buildCells(c, p) {
  const cells = [];
  if (!c.next.hasDue && c.nextDueDate) cells.push({ col: COL.due, type: "date", value: c.nextDueDate });
  cells.push({ col: COL.dueAmt, type: "num", value: p.principal + p.interest });
  cells.push({ col: COL.rno, type: /^\d+$/.test(String(p.receiptNo)) ? "num" : "str", value: p.receiptNo });
  cells.push({ col: COL.pay, type: "date", value: p.date });
  cells.push({ col: COL.dflt, type: "num", value: p.principal });
  cells.push({ col: COL.bal, type: "num", value: p.balanceAfter });
  cells.push({ col: COL.pen, type: "num", value: p.cc });
  cells.push({ col: COL.mode, type: "str", value: p.mode === "Cash" ? "CASH" : "A/C" });
  return cells;
}

// Cells to overwrite when editing an existing payment row
export function buildEditCells(p) {
  const cells = [];
  if (p.dueDate) cells.push({ col: COL.due, type: "date", value: p.dueDate });
  cells.push({ col: COL.dueAmt, type: "num", value: p.principal + p.interest });
  cells.push({ col: COL.rno, type: /^\d+$/.test(String(p.receiptNo)) ? "num" : "str", value: p.receiptNo });
  cells.push({ col: COL.pay, type: "date", value: p.date });
  cells.push({ col: COL.dflt, type: "num", value: p.principal });
  const balStr = String(p.balance ?? "").trim();
  cells.push(
    /^nil$/i.test(balStr)
      ? { col: COL.bal, type: "str", value: "NIL" }
      : { col: COL.bal, type: "num", value: num(balStr) }
  );
  cells.push({ col: COL.pen, type: "num", value: p.cc });
  cells.push({ col: COL.mode, type: "str", value: p.mode === "Cash" ? "CASH" : "A/C" });
  return cells;
}