// Parser & writer for MONTHLY ACCOUNTS workbook (one TAB per year: "2022".."2027", month blocks stacked inside).
// Columns: A = MONTH | B = PARTICULARS | C = INCOME | D = EXPENSES
import { norm, num } from "./sheetmap.js";
import { MONTHS } from "./accounts.js";
import { cellReq } from "./books.js";

const E = (status, message) => Object.assign(new Error(message), { status });
const T = (g, r, c) => String(g[r]?.[c] ?? "").trim();
const round = (n) => Math.round(n * 100) / 100;
const isFormula = (v) => typeof v === "string" && v.startsWith("=");

const MONTH_PREFIXES = MONTHS.map((m, idx) => ({
  idx,
  name: m,
  short: m.slice(0, 3),
}));

function matchMonthTitle(raw) {
  const n = norm(raw);
  if (!n) return -1;
  for (const m of MONTH_PREFIXES) {
    if (n.startsWith(m.name) || n.startsWith(m.short)) return m.idx;
  }
  return -1;
}

export function parseMonthlyAccountsYear(g) {
  const blocks = [];
  for (let r = 0; r + 1 < g.length; r++) {
    const a1 = T(g, r + 1, 0);
    const b1 = T(g, r + 1, 1);
    if (norm(a1) !== "MONTH" || norm(b1) !== "PARTICULARS") continue;

    const monthIdx = matchMonthTitle(T(g, r, 0)) >= 0
      ? matchMonthTitle(T(g, r, 0))
      : matchMonthTitle(T(g, r + 2, 0));
    if (monthIdx < 0) continue;

    const title = T(g, r, 0) || MONTHS[monthIdx];
    const items = [];
    let minusRow = -1;
    let totalRow = -1;

    for (let k = r + 2; k < Math.min(g.length, r + 60); k++) {
      if (k > r + 2 && norm(T(g, k, 0)) === "MONTH" && norm(T(g, k, 1)) === "PARTICULARS") break;
      const colA = T(g, k, 0);
      const part = T(g, k, 1);
      const inc = num(T(g, k, 2));
      const exp = num(T(g, k, 3));

      if (part === "(-)") {
        minusRow = k;
        continue;
      }
      if (norm(colA) === "TOTAL") {
        totalRow = k;
        break;
      }
      if (!part) continue;

      items.push({
        row: k + 1,
        particulars: part,
        income: inc,
        expenses: exp,
      });
    }

    // Optional Cover Kaasu / Final Profit rows directly below TOTAL
    let coverKaasu = 0;
    let finalProfit = null;
    if (totalRow >= 0) {
      for (let k = totalRow + 1; k < Math.min(g.length, totalRow + 4); k++) {
        if (norm(T(g, k, 0)) === "MONTH" && norm(T(g, k, 1)) === "PARTICULARS") break;
        const part = norm(T(g, k, 1));
        if (part.includes("COVERKAASU")) coverKaasu = num(T(g, k, 2));
        else if (part === "FINALPROFIT") finalProfit = num(T(g, k, 2));
      }
    }

    let hpInterest = 0;
    let dlInterest = 0;
    let glInterest = 0;
    let vlInterest = 0;
    let documentIncome = 0;
    let lateFees = 0;
    let miscIncome = 0;
    let totalIncome = 0;
    let totalExpenses = 0;

    for (const it of items) {
      const k = norm(it.particulars);
      if (k === "INTEREST") hpInterest += it.income;
      else if (k === "DLINTEREST") dlInterest += it.income;
      else if (k === "GLINTEREST") glInterest += it.income;
      else if (k === "VLINTEREST" || k === "VLPROFIT") vlInterest += it.income;
      else if (k === "DOCUMENT") documentIncome += it.income;
      else if (k === "LATEFEES") lateFees += it.income;
      else if (it.income > 0) miscIncome += it.income;

      totalIncome += it.income;
      totalExpenses += it.expenses;
    }

    if (totalExpenses === 0 && minusRow >= 0) {
      totalExpenses = num(T(g, minusRow, 2));
    }

    hpInterest = round(hpInterest);
    dlInterest = round(dlInterest);
    glInterest = round(glInterest);
    vlInterest = round(vlInterest);
    documentIncome = round(documentIncome);
    lateFees = round(lateFees);
    miscIncome = round(miscIncome);
    const otherIncome = round(lateFees + glInterest + vlInterest + miscIncome);
    totalIncome = round(totalIncome);
    totalExpenses = round(totalExpenses);
    const profit = round(totalIncome - totalExpenses);

    blocks.push({
      monthIdx,
      month: MONTHS[monthIdx],
      title,
      items,
      hpInterest,
      dlInterest,
      glInterest,
      vlInterest,
      documentIncome,
      lateFees,
      miscIncome,
      otherIncome,
      totalIncome,
      expenses: totalExpenses,
      profit,
      coverKaasu: round(coverKaasu),
      finalProfit: finalProfit !== null ? round(finalProfit) : null,
      sheetTotal: totalRow >= 0 ? num(T(g, totalRow, 2)) : profit,
    });
  }

  return blocks;
}

function clearCellReq(sheetId, rowIdx, col) {
  return {
    updateCells: {
      start: { sheetId, rowIndex: rowIdx, columnIndex: col },
      rows: [{ values: [{}] }],
      fields: "userEnteredValue",
    },
  };
}

function findMonthBlock(g, monthIdx) {
  let targetHeader = -1;
  let minusRow = -1;
  let totalRow = -1;

  for (let r = 0; r + 1 < g.length; r++) {
    if (norm(T(g, r + 1, 0)) !== "MONTH" || norm(T(g, r + 1, 1)) !== "PARTICULARS") continue;
    const idx = matchMonthTitle(T(g, r, 0)) >= 0
      ? matchMonthTitle(T(g, r, 0))
      : matchMonthTitle(T(g, r + 2, 0));
    if (idx !== monthIdx) continue;

    targetHeader = r + 1;
    for (let k = targetHeader + 1; k < Math.min(g.length, targetHeader + 60); k++) {
      if (k > targetHeader + 1 && norm(T(g, k, 0)) === "MONTH" && norm(T(g, k, 1)) === "PARTICULARS") break;
      if (T(g, k, 1) === "(-)") minusRow = k;
      if (norm(T(g, k, 0)) === "TOTAL") {
        totalRow = k;
        break;
      }
    }
    break;
  }

  if (targetHeader < 0) return null;
  const subRow = minusRow > targetHeader + 1 ? minusRow - 1 : totalRow > targetHeader + 1 ? totalRow - 1 : -1;
  if (subRow <= targetHeader) return null;

  return { targetHeader, firstDataRow: targetHeader + 1, subRow, minusRow, totalRow };
}

function subtotalFormulaReqs(sheetId, firstDataRow, newSubRow, newMinusRow) {
  const start1 = firstDataRow + 1;
  const end1 = newSubRow; // 1-based row right above newSubRow
  const reqs = [
    cellReq(sheetId, newSubRow, 2, { type: "formula", value: `=SUM(C${start1}:C${end1})` }),
    cellReq(sheetId, newSubRow, 3, { type: "formula", value: `=SUM(D${start1}:D${end1})` }),
  ];
  if (newMinusRow >= 0) {
    reqs.push(cellReq(sheetId, newMinusRow, 2, { type: "formula", value: `=D${newSubRow + 1}` }));
  }
  return reqs;
}

function locateBlockRow(g, block, row, matchParticulars) {
  const wantNorm = norm(matchParticulars);
  if (row) {
    const k = Number(row) - 1;
    if (k >= block.firstDataRow && k < block.subRow) {
      if (!wantNorm || norm(T(g, k, 1)) === wantNorm) return k;
    }
  }
  if (wantNorm) {
    for (let k = block.firstDataRow; k < block.subRow; k++) {
      if (norm(T(g, k, 1)) === wantNorm) return k;
    }
  }
  return -1;
}

/**
 * Plan Google Sheets batchUpdate requests to add/update an income or expense line
 * in a month block of the MONTHLY ACCOUNTS workbook.
 */
export function planMonthlyAccountEntry(sheetId, g, f, monthIdx, entry) {
  const block = findMonthBlock(g, monthIdx);
  if (!block) {
    throw E(404, `No "${MONTHS[monthIdx]}" block found in this year's tab of Monthly Accounts.`);
  }
  const { targetHeader, firstDataRow, subRow, minusRow } = block;

  const particulars = String(entry.particulars || "").trim().toUpperCase();
  const income = Number(entry.income) || 0;
  const expenses = Number(entry.expenses) || 0;
  const targetCol = income > 0 ? 2 : 3;
  const amount = income > 0 ? income : expenses;

  const wantNorm = norm(particulars);
  let matchRow = -1;
  let blankRow = -1;

  for (let k = firstDataRow; k < subRow; k++) {
    const p = T(g, k, 1);
    const inc = T(g, k, 2);
    const exp = T(g, k, 3);
    if (!p && !inc && !exp) {
      if (blankRow < 0) blankRow = k;
      continue;
    }
    if (p && norm(p) === wantNorm) {
      matchRow = k;
      break;
    }
  }

  const reqs = [];

  if (matchRow >= 0) {
    const curVal = num(T(g, matchRow, targetCol));
    const curFormula = String(f[matchRow]?.[targetCol] ?? "").trim();
    const cellVal = isFormula(curFormula)
      ? { type: "formula", value: `${curFormula}+${amount}` }
      : { type: "num", value: round(curVal + amount) };
    reqs.push(cellReq(sheetId, matchRow, targetCol, cellVal));
    return { requests: reqs, row: matchRow + 1, action: curVal > 0 ? "updated" : "filled" };
  }

  let writeRow = blankRow;
  let shift = 0;
  if (writeRow < 0) {
    writeRow = subRow;
    shift = 1;
    reqs.push({
      insertDimension: {
        range: { sheetId, dimension: "ROWS", startIndex: subRow, endIndex: subRow + 1 },
        inheritFromBefore: true,
      },
    });
  }

  reqs.push(cellReq(sheetId, writeRow, 1, { type: "str", value: particulars }));
  reqs.push(cellReq(sheetId, writeRow, targetCol, { type: "num", value: amount }));
  reqs.push(
    ...subtotalFormulaReqs(
      sheetId,
      firstDataRow,
      subRow + shift,
      minusRow >= 0 ? minusRow + shift : -1
    )
  );

  return { requests: reqs, row: writeRow + 1, action: "added" };
}

/**
 * Edit an existing Monthly Accounts row (replacing particulars, income, and expenses directly).
 * If the row is not yet in the sheet (e.g. live-synced item), adds it via planMonthlyAccountEntry.
 */
export function planMonthlyAccountUpdate(sheetId, g, f, monthIdx, { row, oldParticulars, particulars, income = 0, expenses = 0 }) {
  const block = findMonthBlock(g, monthIdx);
  if (!block) {
    throw E(404, `No "${MONTHS[monthIdx]}" block found in this year's tab of Monthly Accounts.`);
  }
  const cleanPart = String(particulars || "").trim().toUpperCase();
  if (!cleanPart) throw E(400, "Particulars cannot be empty");

  const inc = round(Math.max(0, Number(income) || 0));
  const exp = round(Math.max(0, Number(expenses) || 0));
  const k = locateBlockRow(g, block, row, oldParticulars || cleanPart);

  if (k < 0) {
    if (inc === 0 && exp === 0) {
      throw E(404, "Entry not found in this month's Monthly Accounts sheet.");
    }
    return planMonthlyAccountEntry(sheetId, g, f, monthIdx, { particulars: cleanPart, income: inc, expenses: exp });
  }

  const reqs = [
    cellReq(sheetId, k, 1, { type: "str", value: cleanPart }),
    inc > 0 ? cellReq(sheetId, k, 2, { type: "num", value: inc }) : clearCellReq(sheetId, k, 2),
    exp > 0 ? cellReq(sheetId, k, 3, { type: "num", value: exp }) : clearCellReq(sheetId, k, 3),
    ...subtotalFormulaReqs(sheetId, block.firstDataRow, block.subRow, block.minusRow),
  ];

  return { requests: reqs, row: k + 1, action: "updated", particulars: cleanPart };
}

/**
 * Delete a Monthly Accounts row from the month block and keep subtotal formulas intact.
 */
export function planMonthlyAccountDelete(sheetId, g, monthIdx, { row, particulars }) {
  const block = findMonthBlock(g, monthIdx);
  if (!block) {
    throw E(404, `No "${MONTHS[monthIdx]}" block found in this year's tab of Monthly Accounts.`);
  }
  const k = locateBlockRow(g, block, row, particulars);
  if (k < 0) {
    throw E(404, "Entry not found in this month's Monthly Accounts sheet.");
  }

  const removedParticulars = T(g, k, 1) || String(particulars || "").trim().toUpperCase();
  const dataRowCount = block.subRow - block.firstDataRow;
  const reqs = [];

  if (dataRowCount > 1) {
    reqs.push({
      deleteDimension: {
        range: { sheetId, dimension: "ROWS", startIndex: k, endIndex: k + 1 },
      },
    });
    reqs.push(
      ...subtotalFormulaReqs(
        sheetId,
        block.firstDataRow,
        block.subRow - 1,
        block.minusRow >= 0 ? block.minusRow - 1 : -1
      )
    );
  } else {
    reqs.push(clearCellReq(sheetId, k, 1), clearCellReq(sheetId, k, 2), clearCellReq(sheetId, k, 3));
    reqs.push(...subtotalFormulaReqs(sheetId, block.firstDataRow, block.subRow, block.minusRow));
  }

  return { requests: reqs, row: k + 1, particulars: removedParticulars };
}

/**
 * Adjust an existing Monthly Accounts row by a signed delta (used for Edit / Delete undo).
 * If delta > 0, delegates to planMonthlyAccountEntry; if delta < 0, subtracts down to 0.
 */
export function planMonthlyAccountAdjust(sheetId, g, f, monthIdx, { particulars, incomeDelta = 0, expensesDelta = 0 }) {
  if (incomeDelta > 0 || expensesDelta > 0) {
    return planMonthlyAccountEntry(sheetId, g, f, monthIdx, {
      particulars,
      income: Math.max(0, incomeDelta),
      expenses: Math.max(0, expensesDelta),
    });
  }

  const delta = incomeDelta < 0 ? incomeDelta : expensesDelta;
  const targetCol = incomeDelta < 0 ? 2 : 3;
  if (delta >= 0) return null;

  let targetHeader = -1;
  let minusRow = -1;
  let totalRow = -1;
  for (let r = 0; r + 1 < g.length; r++) {
    if (norm(T(g, r + 1, 0)) !== "MONTH" || norm(T(g, r + 1, 1)) !== "PARTICULARS") continue;
    const idx = matchMonthTitle(T(g, r, 0)) >= 0
      ? matchMonthTitle(T(g, r, 0))
      : matchMonthTitle(T(g, r + 2, 0));
    if (idx !== monthIdx) continue;
    targetHeader = r + 1;
    for (let k = targetHeader + 1; k < Math.min(g.length, targetHeader + 60); k++) {
      if (k > targetHeader + 1 && norm(T(g, k, 0)) === "MONTH" && norm(T(g, k, 1)) === "PARTICULARS") break;
      if (T(g, k, 1) === "(-)") minusRow = k;
      if (norm(T(g, k, 0)) === "TOTAL") { totalRow = k; break; }
    }
    break;
  }
  if (targetHeader < 0) return null;
  const subRow = minusRow > targetHeader + 1 ? minusRow - 1 : totalRow > targetHeader + 1 ? totalRow - 1 : -1;
  if (subRow <= targetHeader) return null;

  const wantNorm = norm(particulars);
  for (let k = targetHeader + 1; k < subRow; k++) {
    if (norm(T(g, k, 1)) === wantNorm) {
      const curVal = num(T(g, k, targetCol));
      const nextVal = round(Math.max(0, curVal + delta));
      const curFormula = String(f[k]?.[targetCol] ?? "").trim();
      const cellVal = isFormula(curFormula) && nextVal > 0
        ? { type: "formula", value: `${curFormula}${delta}` }
        : { type: "num", value: nextVal };
      return { requests: [cellReq(sheetId, k, targetCol, cellVal)], row: k + 1, action: "adjusted" };
    }
  }
  return null;
}

/**
 * Classify a Daily Book manual entry to decide whether it should auto-sync to Monthly Accounts.
 * Only true company incomes (GL/VL Interest, Document, Late Fees, etc.) and true company expenses
 * (Rent, Salary, Flower, EB Bill, Taxes, Cover Amount, etc.) are synced—never loan/bank payouts.
 */
export function classifyDailyForMonthly(particulars, received, paid) {
  const part = String(particulars || "").trim().toUpperCase().replace(/\s+/g, " ");
  if (!part) return null;
  if (/^(HP|DL|GL|VL|ODL)[\s-]*\d/i.test(part)) return null;
  if (/^AMOUNT\b/i.test(part)) return null;

  if (received > 0) {
    if (/\bGL[\s-]*(?:INTEREST|INT)\b/i.test(part)) {
      return { particulars: part === "GL INT" || part === "GL-INTEREST" ? "GL INTEREST" : part, income: received, expenses: 0 };
    }
    if (/\bVL[\s-]*(?:INTEREST|INT|PROFIT)\b/i.test(part)) {
      return { particulars: part === "VL INT" || part === "VL-INTEREST" ? "VL INTEREST" : part, income: received, expenses: 0 };
    }
    if (/\b(DOCUMENT|HP\s*DOC(?:UMENT)?|DOC\s*CHARGES?)\b/i.test(part)) {
      return { particulars: "DOCUMENT", income: received, expenses: 0 };
    }
    if (/\b(GL\s*DOCUMENT|LATE\s*FEES|MONEY\s*TRANSFER|DL\s*INTEREST)\b/i.test(part)) {
      return { particulars: part, income: received, expenses: 0 };
    }
    if (
      !/\b(BANK|A\/?C|DEPOSIT|LOAN|CHEETU|CHETTU|ADVANCE)\b/i.test(part) &&
      /\b(INCOME|PROFIT|COMMISSION|RENT\s*(?:RECEIVED|INCOME))\b/i.test(part)
    ) {
      return { particulars: part, income: received, expenses: 0 };
    }
    return null;
  }

  if (paid > 0) {
    if (/\b(LOAN|BANK\s*A\/?C|A\/?C\s*DEPOSIT|DEPOSIT\s*RETURN)\b/i.test(part)) {
      return null;
    }
    if (/\b(RENT|SALARY|EB[\s-]*BILL|CURRENT\s*BILL|FLOWER|WATER|TEA|PETROL|DIESEL|RECHARGE|DEPOSIT\s*INTEREST|COVER\s*AMOUNT|STATIONERY|STATIONARY|STAMP|CLEANING|DONATION|BONUS|INCOME\s*TAX|TAX|CALENDER|CALENDAR|BILL\s*BOOK|POOJA|POOJAI|GREASE|CCTV|BANK\s*CHARGES|LABOUR|MAINTENANCE|REPAIR|EXPENSE|EXPENSES|EXPS)\b/i.test(part)) {
      return { particulars: part, income: 0, expenses: paid };
    }
    return null;
  }

  return null;
}
