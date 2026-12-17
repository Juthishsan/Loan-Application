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

/**
 * Plan Google Sheets batchUpdate requests to add/update an income or expense line
 * in a month block of the MONTHLY ACCOUNTS workbook.
 */
export function planMonthlyAccountEntry(sheetId, g, f, monthIdx, entry) {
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

  if (targetHeader < 0) {
    throw E(404, `No "${MONTHS[monthIdx]}" block found in this year's tab of Monthly Accounts.`);
  }

  // Subtotal row is right above (-), or right above TOTAL if (-) is missing
  const subRow = minusRow > targetHeader + 1 ? minusRow - 1 : totalRow > targetHeader + 1 ? totalRow - 1 : -1;
  if (subRow <= targetHeader) {
    throw E(422, `Could not locate subtotal row in ${MONTHS[monthIdx]} block.`);
  }

  const particulars = String(entry.particulars || "").trim().toUpperCase();
  const income = Number(entry.income) || 0;
  const expenses = Number(entry.expenses) || 0;
  const targetCol = income > 0 ? 2 : 3;
  const amount = income > 0 ? income : expenses;

  const wantNorm = norm(particulars);
  let matchRow = -1;
  let blankRow = -1;

  for (let k = targetHeader + 1; k < subRow; k++) {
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
  const firstDataRow = targetHeader + 1;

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

  // Keep subtotal SUM formulas covering all data rows (firstDataRow .. subRow + shift - 1)
  const newSubRow = subRow + shift;
  const start1 = firstDataRow + 1;
  const end1 = newSubRow; // 1-based row right above newSubRow
  reqs.push(cellReq(sheetId, newSubRow, 2, { type: "formula", value: `=SUM(C${start1}:C${end1})` }));
  reqs.push(cellReq(sheetId, newSubRow, 3, { type: "formula", value: `=SUM(D${start1}:D${end1})` }));
  if (minusRow >= 0) {
    reqs.push(cellReq(sheetId, minusRow + shift, 2, { type: "formula", value: `=D${newSubRow + 1}` }));
  }

  return { requests: reqs, row: writeRow + 1, action: "added" };
}
