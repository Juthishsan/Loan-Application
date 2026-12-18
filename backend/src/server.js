import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
dotenv.config({ path: new URL("../.env", import.meta.url) });
import express from "express";
import cors from "cors";
import { google } from "googleapis";
import { parseCustomer, buildCells, buildEditCells, parseDMY, num, norm } from "./services/sheetmap.js";
import { cellReq, parseMonth, monthlySummary, monthlyRequests, hpClearRequests, monthlyRemoveRequests } from "./services/books.js";
import { lateFee, parseLate, lateRequests, lateRemoveRequests, lateSummary } from "./services/latefees.js";
import { MONTHS, parseBlocks, summary, planEntry, planBag, planDelete, planDlDelete, lastBoxRef, collectDailyParticularsStats } from "./services/accounts.js";
import { parseDlInput, findDlBlocks, parseDlCustomer, buildDlTransactionReqs, buildDlEditReqs, buildDlUndoReqs, parseDlInterest, dlInterestRequests, dlInterestRemoveRequests } from "./services/dlmap.js";
import { parseMonthlyAccountsYear, planMonthlyAccountEntry, planMonthlyAccountAdjust, planMonthlyAccountUpdate, planMonthlyAccountDelete, classifyDailyForMonthly } from "./services/monthlyaccounts.js";
import { parseDocFeesMonth, planDocFeeEntry } from "./services/docfees.js";
import { addAuditLog, getAuditSnapshot, revokeSession, revokeOtherSessions } from "./services/audit.js";
import { collectBackupTargets, exportFullBackupZip, previewBackupZip, restoreBackupZip } from "./services/backup.js";
import { registerAuthRoutes, requireAuth } from "./middleware/auth.js";

function createGoogleAuth() {
  const scopes = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive.readonly",
  ];
  const jsonEnv = (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "").trim();
  if (jsonEnv) {
    try {
      const credentials = JSON.parse(jsonEnv);
      return new google.auth.GoogleAuth({ credentials, scopes });
    } catch (e) {
      console.error("Invalid GOOGLE_SERVICE_ACCOUNT_JSON:", e.message);
      throw e;
    }
  }
  const clientEmail = (process.env.GOOGLE_CLIENT_EMAIL || process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "").trim();
  const privateKey = (process.env.GOOGLE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (clientEmail && privateKey) {
    return new google.auth.GoogleAuth({
      credentials: { client_email: clientEmail, private_key: privateKey },
      scopes,
    });
  }
  return new google.auth.GoogleAuth({ scopes });
}

const auth = createGoogleAuth();
const sheets = google.sheets({ version: "v4", auth });
const drive = google.drive({ version: "v3", auth });

const ID = process.env.SHEET_ID;                     // HP tabs in ONE spreadsheet (mode B)
const FOLDER = process.env.DRIVE_FOLDER_ID;          // one Google Sheet per customer in a folder (mode A)
const DAILY_ID = process.env.DAILY_SHEET_ID;         // DAILY ACCOUNTS workbook (one tab per month, one block per day)
const DAILY_TEMPLATE = process.env.DAILY_TEMPLATE_TAB || "FROMT";
const MONTHLY_ID = process.env.MONTHLY_SHEET_ID;     // ASAL & VATTI workbook: one tab per year ("2026"), month blocks inside
const MONTHLY_TAB = process.env.MONTHLY_TAB;         // optional: force one tab name instead of the year tab
const MONTHLY_ACCOUNTS_ID = process.env.MONTHLY_ACCOUNTS_SHEET_ID; // MONTHLY ACCOUNTS workbook: one tab per year ("2022".."2027")
const DOCFEE_ID = process.env.DOCFEE_SHEET_ID;       // DOCUMENT FEES workbook: one tab per year ("2022".."2026")
const CC_TO_VATTI = process.env.CC_TO_VATTI === "true"; // default: C.C. (penalty) is NOT part of asal / vatti
const LATEFEE_ID = process.env.LATEFEE_SHEET_ID;     // LATE FEES workbook: one tab per year, month blocks inside
const DL_ID = process.env.DL_SHEET_ID;               // DL DETAILS workbook: one tab per DL customer ("DL-1", "DL-8" ...)
const DL_INTEREST_ID = process.env.DL_INTEREST_SHEET_ID; // DL - INTEREST workbook: one tab per year, month blocks inside
const RULE = { grace: Number(process.env.LATE_GRACE_DAYS ?? 5), rate: Number(process.env.LATE_RATE_PER_DAY ?? 10) }; // free days, rupees per day

const app = express();
app.set("trust proxy", 1);

const allowedOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      const cleanOrigin = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(cleanOrigin)) return cb(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(cleanOrigin)) {
        return cb(null, true);
      }
      return cb(Object.assign(new Error("CORS origin not allowed"), { status: 403 }));
    },
    exposedHeaders: ["Content-Disposition", "X-Backup-Filename"],
  })
);
app.use(express.json({ limit: "50mb" }));

app.get("/", (req, res) => res.json({ ok: true, service: "skmt-backend" }));
app.get("/health", (req, res) => res.json({ ok: true, service: "skmt-backend" }));

/* ---------- AUTHENTICATION & PROTECTED API GUARD ---------- */
registerAuthRoutes(app);
app.use("/api", (req, res, next) => {
  if (req.path.startsWith("/auth/")) return next();
  return requireAuth(req, res, next);
});

const E = (status, message) => Object.assign(new Error(message), { status });
const fail = (res, e) => {
  const mine = typeof e.status === "number" && !e.response;   // our own errors; anything else came from Google
  console.error("ERROR:", e.message, e.errors ? JSON.stringify(e.errors) : "");
  res.status(mine ? e.status : 502).json({ error: mine ? e.message : "Google Sheets error: " + e.message });
};
const istTodayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const findYearTab = (tabs, year) => {
  const y = String(year).trim();
  return tabs.find((t) => t.title.trim() === y) || tabs.find((t) => t.title.includes(y));
};
const isoOrThrow = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) throw E(400, "Invalid date"); return s; };
let last = Promise.resolve(); // one write at a time
const queue = (fn) => { const run = last.then(fn); last = run.catch(() => {}); return run; };

/* ---------- helpers ---------- */
const hpNum = (s) => {
  const m = String(s ?? "").match(/HP[\s_.-]*0*(\d+)/i) || String(s ?? "").match(/^\s*0*(\d+)\s*$/);
  return m ? m[1] : null;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Google sometimes answers 429 / 500 / 503 for a moment ("Internal error encountered"). Try again a few times before giving up.
async function retry(fn, tries = 4) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      const code = Number(e.code || e.response?.status);
      if (i >= tries - 1 || ![429, 500, 502, 503, 504].includes(code)) throw e;
      console.warn(`Google returned ${code}, trying again (${i + 1}/${tries - 1})...`);
      await sleep(700 * 2 ** i);
    }
  }
}
const tabCache = new Map();                                   // tab list per spreadsheet, kept for 20 s to save Google calls
const tabsOf = async (spreadsheetId) => {
  const hit = tabCache.get(spreadsheetId);
  if (hit && Date.now() - hit.at < 20000) return hit.tabs;
  const { data } = await retry(() => sheets.spreadsheets.get({ spreadsheetId, fields: "sheets.properties(sheetId,title,index,gridProperties(rowCount))" }));
  const tabs = data.sheets.map((s) => ({ ...s.properties, rowCount: s.properties.gridProperties?.rowCount || 1000 }));
  tabCache.set(spreadsheetId, { at: Date.now(), tabs });
  return tabs;
};
const read = (spreadsheetId, title, range, render) => retry(async () =>
  (await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${title}'!${range}`, ...(render ? { valueRenderOption: render } : {}) })).data.values || []);
const send = (spreadsheetId, requests) => {
  tabCache.delete(spreadsheetId);                             // rows or tabs may change
  const go = () => sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  return requests.every((q) => q.updateCells || q.repeatCell) ? retry(go) : go();   // plain cell/format writes are safe to repeat; inserts, deletes and copies are tried once
};

/* ---------- HP sheets & smart search index ---------- */
const __serverDir = path.dirname(fileURLToPath(import.meta.url));
const HP_INDEX_FILE = path.resolve(__serverDir, "../data/hp-index.json");
const hpIndex = new Map();
try {
  if (fs.existsSync(HP_INDEX_FILE)) {
    const raw = JSON.parse(fs.readFileSync(HP_INDEX_FILE, "utf8"));
    for (const [k, v] of Object.entries(raw || {})) hpIndex.set(k, v);
  }
} catch {}
function saveHpIndex(hpNo, c) {
  if (!hpNo || !c) return;
  hpIndex.set(String(hpNo), {
    hpNo: String(hpNo),
    name: c.name || "",
    vehicleNo: c.vehicleNo || "",
    phone: c.phones?.[0] || "",
    balance: c.balance ?? 0,
  });
  try {
    const dir = path.dirname(HP_INDEX_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(HP_INDEX_FILE, JSON.stringify(Object.fromEntries(hpIndex), null, 2), "utf8");
  } catch {}
}
function nameFromTitle(title) {
  return String(title || "")
    .replace(/^\s*HP[\s_.-]*\d+\s*[-:.]?\s*/i, "")
    .trim();
}

let cache = { at: 0, files: [] };
async function listFiles() {
  if (Date.now() - cache.at < 60000) return cache.files;
  const files = []; let pageToken;
  do {
    const { data } = await drive.files.list({
      q: `'${FOLDER}' in parents and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
      fields: "nextPageToken, files(id,name)", pageSize: 1000, pageToken,
    });
    files.push(...data.files); pageToken = data.nextPageToken;
  } while (pageToken);
  cache = { at: Date.now(), files };
  return files;
}
async function listHpDirectory() {
  if (!FOLDER && !ID) throw E(400, "SHEET_ID or DRIVE_FOLDER_ID is not set in .env");
  const rawItems = FOLDER
    ? (await listFiles()).map((f) => ({ id: f.id, title: f.name }))
    : (await tabsOf(ID)).map((t) => ({ id: ID, title: t.title }));
  const byHp = new Map();
  for (const item of rawItems) {
    const no = hpNum(item.title);
    if (!no) continue;
    const cached = hpIndex.get(no);
    byHp.set(no, {
      hpNo: no,
      label: `HP-${no}`,
      title: item.title,
      name: cached?.name || nameFromTitle(item.title),
      vehicleNo: cached?.vehicleNo || "",
      phone: cached?.phone || "",
      balance: cached?.balance ?? null,
    });
  }
  return [...byHp.values()].sort((a, b) => Number(a.hpNo) - Number(b.hpNo));
}
async function locate(input) {
  let want = hpNum(input);
  if (!want) {
    const q = String(input ?? "").trim().toLowerCase();
    if (!q) throw E(400, "Enter an HP number, name, phone, or vehicle number");
    const dir = await listHpDirectory();
    const matches = dir.filter(
      (x) =>
        x.hpNo.includes(q) ||
        x.label.toLowerCase().includes(q) ||
        x.name.toLowerCase().includes(q) ||
        x.vehicleNo.toLowerCase().includes(q) ||
        x.phone.includes(q)
    );
    if (!matches.length) throw E(404, `No HP customer found matching "${input}"`);
    if (matches.length > 1) {
      const preview = matches.slice(0, 4).map((m) => `${m.label}${m.name ? ` (${m.name})` : ""}`).join(", ");
      throw E(409, `Multiple customers match "${input}": ${preview}. Pick one from the suggestions.`);
    }
    want = matches[0].hpNo;
  }
  let spreadsheetId = ID;
  if (FOLDER) {
    const hits = (await listFiles()).filter((f) => hpNum(f.name) === want);
    if (!hits.length) throw E(404, `No Google Sheet named like "HP-${want}" in the Drive folder (is it still an .xlsx file?)`);
    if (hits.length > 1) throw E(409, `More than one file found for HP ${want}`);
    spreadsheetId = hits[0].id;
  } else if (!spreadsheetId) {
    throw E(400, "SHEET_ID or DRIVE_FOLDER_ID is not set in .env");
  }
  const tabs = await tabsOf(spreadsheetId);
  const tab = FOLDER ? tabs[0] : tabs.find((t) => hpNum(t.title) === want);
  if (!tab) throw E(404, `No tab for HP ${want}. Tabs found: ${tabs.map((t) => t.title).join(", ")}`);
  return { spreadsheetId, tab };
}
const readHp = ({ spreadsheetId, tab }) => read(spreadsheetId, tab.title, "A1:N40");

/* ---------- DAILY ACCOUNTS: month tab -> day block ---------- */
async function monthTab(iso, create) {
  if (!DAILY_ID) throw E(400, "DAILY_SHEET_ID is not set in .env");
  const tabs = await tabsOf(DAILY_ID);
  const name = MONTHS[Number(iso.slice(5, 7)) - 1];
  const monthAliases = (mName) => (mName === "FEBRUARY" ? ["FEBRUARY", "FEBUARY"] : [mName]);
  const tpl = tabs.find((t) => t.title === DAILY_TEMPLATE);
  let tab = tabs.find((t) => monthAliases(name).includes(norm(t.title)));
  if (!tab && create) {                                   // first entry of a new month: copy the template tab
    if (!tpl) throw E(404, `Template tab "${DAILY_TEMPLATE}" not found in the daily accounts file`);
    const { data } = await send(DAILY_ID, [{ duplicateSheet: { sourceSheetId: tpl.sheetId, newSheetName: name, insertSheetIndex: tabs.length } }]);
    const p = data.replies[0].duplicateSheet.properties;
    tab = { sheetId: p.sheetId, title: p.title, rowCount: p.gridProperties?.rowCount || 1000 };
  }
  return tab ? { tab, tpl, tabs } : null;
}
const readMonth = (title) => read(DAILY_ID, title, "A1:D3000");

async function recordDaily(iso, entry) {
  const m = await monthTab(iso, true);
  if (!m.tpl) throw E(404, `Template tab "${DAILY_TEMPLATE}" not found in the daily accounts file`);
  const g = await readMonth(m.tab.title);
  const ctx = { sheetId: m.tab.sheetId, rowCount: m.tab.rowCount, tplSheetId: m.tpl.sheetId };
  const getPrevBox = async () => {                        // first day of a month: B/F = last day of the previous month
    const prevName = MONTHS[(Number(iso.slice(5, 7)) + 10) % 12];
    const prevAliases = prevName === "FEBRUARY" ? ["FEBRUARY", "FEBUARY"] : [prevName];
    const prev = m.tabs.find((t) => prevAliases.includes(norm(t.title)));
    return prev ? lastBoxRef(await readMonth(prev.title), prev.title, false) : null;
  };
  const plan = await planEntry(ctx, g, iso, entry, getPrevBox);
  await send(DAILY_ID, plan.requests);
  return { tab: m.tab.title, row: plan.row, serial: plan.serial };
}

/* ---------- MONTHLY SHEET ---------- */
async function monthlyTab(year) {
  if (!MONTHLY_ID) throw E(400, "MONTHLY_SHEET_ID is not set in .env");
  const tabs = await tabsOf(MONTHLY_ID);
  const want = MONTHLY_TAB || String(year);
  const tab = tabs.find((t) => t.title === want);
  if (!tab) throw E(404, `No tab named "${want}" in the asal & vatti workbook. Copy last year's tab, rename it ${want} and clear the amounts.`);
  return tab;
}
async function recordMonthly(iso, asal, vatti) {
  const tab = await monthlyTab(iso.slice(0, 4));
  const [g, f] = await Promise.all([read(MONTHLY_ID, tab.title, "A1:H800"), read(MONTHLY_ID, tab.title, "A1:H800", "FORMULA")]);
  const b = parseMonth(g, Number(iso.slice(5, 7)) - 1, iso);
  const plan = monthlyRequests(tab.sheetId, b, g, f, iso, asal, vatti);
  await send(MONTHLY_ID, plan.requests);
  return { row: plan.row };
}

/* ---------- MONTHLY ACCOUNTS AUTO-SYNC ---------- */
async function syncMonthlyAccount(iso, { particulars, incomeDelta = 0, expensesDelta = 0 }) {
  if (!MONTHLY_ACCOUNTS_ID || (!incomeDelta && !expensesDelta)) return false;
  const year = iso.slice(0, 4);
  const monthIdx = Number(iso.slice(5, 7)) - 1;
  const tabs = await tabsOf(MONTHLY_ACCOUNTS_ID);
  const tab = findYearTab(tabs, year);
  if (!tab) return false;
  const [g, f] = await Promise.all([
    read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600"),
    read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600", "FORMULA"),
  ]);
  const plan = planMonthlyAccountAdjust(tab.sheetId, g, f, monthIdx, {
    particulars,
    incomeDelta,
    expensesDelta,
  });
  if (!plan) return false;
  await send(MONTHLY_ACCOUNTS_ID, plan.requests);
  return true;
}

/* ---------- DOCUMENT FEES SHEET ---------- */
async function recordDocFee(iso, { hp = "-", rhp = "-", amount }) {
  if (!DOCFEE_ID || !(Number(amount) > 0)) return false;
  const year = iso.slice(0, 4);
  const monthIdx = Number(iso.slice(5, 7)) - 1;
  const tabs = await tabsOf(DOCFEE_ID);
  const tab = findYearTab(tabs, year);
  if (!tab) return false;
  const g = await read(DOCFEE_ID, tab.title, "A1:F600");
  const plan = planDocFeeEntry(tab.sheetId, g, monthIdx, {
    dateIso: iso,
    hp: String(hp || "-").trim() || "-",
    rhp: String(rhp || "-").trim() || "-",
    amount: Number(amount),
  });
  await send(DOCFEE_ID, plan.requests);
  return { row: plan.row };
}

/* ---------- LATE FEES SHEET ---------- */
async function recordLate(rec) {
  const year = rec.date.slice(0, 4);
  const allTabs = await tabsOf(LATEFEE_ID);
  const tab = allTabs.find((t) => t.title.trim() === year) || allTabs.find((t) => t.title.trim().includes(year));
  if (!tab) throw E(404, `No tab named "${year}" in the late fees workbook. Copy last year's tab, rename it ${year} and clear the rows.`);
  const g = await read(LATEFEE_ID, tab.title, "A1:H600");
  const plan = lateRequests(tab.sheetId, g, parseLate(g, Number(rec.date.slice(5, 7)) - 1), rec);
  if (!plan) return { skipped: true };                    // this bill is already in the sheet
  await send(LATEFEE_ID, plan.requests);
  return { row: plan.row };
}

/* ---------- API: customers ---------- */
app.get("/api/customers", async (req, res) => {
  try {
    const list = await listHpDirectory();
    const q = String(req.query.q ?? "").trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (x) =>
            x.hpNo.includes(q) ||
            x.label.toLowerCase().includes(q) ||
            x.name.toLowerCase().includes(q) ||
            x.vehicleNo.toLowerCase().includes(q) ||
            x.phone.includes(q)
        )
      : list;
    res.json({ list: filtered });
  } catch (e) { fail(res, e); }
});

app.get("/api/customers/:hp", async (req, res) => {
  try {
    const loc = await locate(req.params.hp);
    const parsed = parseCustomer(await readHp(loc));
    const resolvedHp = hpNum(parsed.hpNo) || hpNum(loc.tab.title) || hpNum(req.params.hp);
    saveHpIndex(resolvedHp, parsed);
    res.json({ ...parsed, rule: RULE });
  } catch (e) { fail(res, e); }
});

/* ---------- API: payment (HP sheet -> daily book -> monthly sheet) ---------- */
app.post("/api/payments", async (req, res) => {
  try {
    const b = req.body;
    const p = { principal: Number(b.principal) || 0, interest: Number(b.interest) || 0, receiptNo: String(b.receiptNo || "").trim(), date: isoOrThrow(b.date), mode: b.mode };
    if (!p.receiptNo) throw E(400, "Receipt number is required");

    const out = await queue(async () => {
      const loc = await locate(b.hpNo);
      const c = parseCustomer(await readHp(loc));
      if (!c.next) throw E(409, "No empty installment row left in this sheet");
      if (c.payments.some((x) => x.rno === p.receiptNo)) throw E(409, `Receipt ${p.receiptNo} is already entered in this sheet`);
      if (p.principal > c.balance) throw E(400, "Principal is more than the balance");

      // C.C. (late fee): nothing for the first 5 days after the due date, then days x 10 (day 6 = 60, day 7 = 70 ...).
      // If the form sends its own C.C. (for example a waiver) that value is used; otherwise the rule decides.
      const late = lateFee(c.nextDueDate, p.date, RULE);
      p.cc = b.cc === undefined || b.cc === null || b.cc === "" ? late.amount : Number(b.cc) || 0;
      if (p.principal < 0 || p.interest < 0 || p.cc < 0) throw E(400, "Amounts cannot be negative");
      const total = p.principal + p.interest + p.cc;
      if (total <= 0) throw E(400, "Amount is required");
      p.balanceAfter = Math.round((c.balance - p.principal) * 100) / 100;

      // 1) HP sheet (the main record; PENALTY column = C.C.)
      const hpReqs = buildCells(c, p).map((x) => cellReq(loc.tab.sheetId, c.next.row - 1, x.col, x));
      try { await send(loc.spreadsheetId, hpReqs); }
      catch (e) {
        console.error("HP sheet write failed. Requests sent:", JSON.stringify(hpReqs));
        throw Object.assign(new Error(`The HP sheet could not be written (${e.message}). Nothing was saved, please try again.`), { status: 502 });
      }

      // 2) daily accounts, 3) asal & vatti sheet, 4) late fees sheet. A failure here does not undo step 1; it is reported as a warning.
      const warnings = [];
      const hpCode = hpNum(c.hpNo) || hpNum(b.hpNo);
      if (DAILY_ID) {
        try {
          const nm = String(c.name || "").replace(/\s+/g, "").toUpperCase();
          const part = `HP-${hpCode} ${nm} (${c.next.sno} DUE) R.${p.receiptNo}${p.mode === "Cash" ? "" : " (A/C)"}`;
          await recordDaily(p.date, { kind: "hp", particulars: part, received: total, paid: 0 });
        } catch (e) { console.error("daily:", e.message); warnings.push("Daily accounts: " + e.message); }
      }
      if (MONTHLY_ID) {
        try { await recordMonthly(p.date, p.principal, p.interest + (CC_TO_VATTI ? p.cc : 0)); }
        catch (e) { console.error("monthly:", e.message); warnings.push("Asal & vatti sheet: " + e.message); }
      }
      if (LATEFEE_ID && p.cc > 0) {
        try { await recordLate({ hp: Number(hpCode), bill: p.receiptNo, date: p.date, days: late.days, amount: p.cc }); }
        catch (e) { console.error("late fee:", e.message); warnings.push("Late fees sheet: " + e.message); }
      }
      if (MONTHLY_ACCOUNTS_ID) {
        try {
          if (p.interest > 0) await syncMonthlyAccount(p.date, { particulars: "INTEREST", incomeDelta: p.interest });
          if (p.cc > 0) await syncMonthlyAccount(p.date, { particulars: "LATE FEES", incomeDelta: p.cc });
        } catch (e) { console.error("monthly accounts:", e.message); warnings.push("Monthly accounts: " + e.message); }
      }
      console.log(`Saved HP ${c.hpNo} receipt ${p.receiptNo} at row ${c.next.row}, late ${late.days} days, C.C. ${p.cc}`);
      addAuditLog({
        action: "HP_PAYMENT_SAVE",
        status: warnings.length ? "warning" : "success",
        req,
        sessionId: req.sessionId,
        details: `HP-${hpNum(c.hpNo) || hpNum(b.hpNo)} Receipt #${p.receiptNo} (${p.mode}) ₹${total}`,
      });
      return { ok: true, row: c.next.row, sno: c.next.sno, balanceAfter: p.balanceAfter, late: { days: late.days, expected: late.amount, charged: p.cc }, warnings };
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

/* ---------- REMOVING A SAVED PAYMENT FROM EVERY SHEET ---------- */
const isoOf = (s) => { const d = parseDMY(s); return d ? `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}` : null; };

async function removeDaily(iso, hp, rno) {
  const m = await monthTab(iso, false);
  if (!m) return false;
  const plan = planDelete({ sheetId: m.tab.sheetId }, await readMonth(m.tab.title), iso, hp, rno);
  if (!plan) return false;
  await send(DAILY_ID, plan.requests);
  return true;
}
async function removeMonthly(iso, asal, vatti) {
  const tab = await monthlyTab(iso.slice(0, 4));
  const [g, f] = await Promise.all([read(MONTHLY_ID, tab.title, "A1:H800"), read(MONTHLY_ID, tab.title, "A1:H800", "FORMULA")]);
  const plan = monthlyRemoveRequests(tab.sheetId, parseMonth(g, Number(iso.slice(5, 7)) - 1, iso), g, f, iso, asal, vatti);
  if (!plan) return false;
  await send(MONTHLY_ID, plan.requests);
  return true;
}
async function removeLate(iso, bill) {
  const year = iso.slice(0, 4);
  const allTabs = await tabsOf(LATEFEE_ID);
  const tab = allTabs.find((t) => t.title.trim() === year) || allTabs.find((t) => t.title.trim().includes(year));
  if (!tab) return false;
  const g = await read(LATEFEE_ID, tab.title, "A1:H600");
  const plan = lateRemoveRequests(tab.sheetId, g, parseLate(g, Number(iso.slice(5, 7)) - 1), bill);
  if (!plan) return false;
  await send(LATEFEE_ID, plan.requests);
  return true;
}

// Only the LATEST entry of an HP can be deleted (an older one would break the balances below it).
app.delete("/api/payments/:hp/:rno", async (req, res) => {
  try {
    const rno = String(req.params.rno).trim();
    if (!/^[A-Za-z0-9-]{1,20}$/.test(rno)) throw E(400, "Invalid receipt number");
    const out = await queue(async () => {
      const loc = await locate(req.params.hp);
      const c = parseCustomer(await readHp(loc));
      const last = c.payments[c.payments.length - 1];
      if (!last) throw E(404, "This HP has no entries to delete");
      if (last.rno !== rno) throw E(409, `Only the latest entry can be deleted (the latest is receipt ${last.rno}). Delete the later entries first.`);

      const principal = num(last.dflt), interest = Math.max(0, num(last.dueAmt) - principal), cc = num(last.penalty), iso = isoOf(last.payDate);
      const hp = String(c.hpNo || hpNum(req.params.hp)).replace(/\D/g, "");

      // 1) HP sheet first: the row goes back to empty
      await send(loc.spreadsheetId, hpClearRequests(loc.tab.sheetId, c, last));

      // 2) the other sheets. Anything that fails is reported, so you can fix that one sheet by hand.
      const warnings = [];
      const step = async (name, enabled, fn) => {
        if (!enabled) return;
        try { if (!(await fn())) warnings.push(`${name}: nothing found to remove (already removed?)`); }
        catch (e) { console.error(name + ":", e.message); warnings.push(`${name}: ${e.message}`); }
      };
      if (!iso) warnings.push("The pay date could not be read, so the other sheets were not changed");
      else {
        await step("Daily accounts", DAILY_ID, () => removeDaily(iso, hp, rno));
        await step("Asal & vatti sheet", MONTHLY_ID, () => removeMonthly(iso, principal, interest + (CC_TO_VATTI ? cc : 0)));
        await step("Late fees sheet", LATEFEE_ID && cc > 0, () => removeLate(iso, rno));
        if (MONTHLY_ACCOUNTS_ID) {
          if (interest > 0) await step("Monthly accounts (HP Interest)", true, () => syncMonthlyAccount(iso, { particulars: "INTEREST", incomeDelta: -interest }));
          if (cc > 0) await step("Monthly accounts (Late Fees)", true, () => syncMonthlyAccount(iso, { particulars: "LATE FEES", incomeDelta: -cc }));
        }
      }
      console.log(`Deleted HP ${hp} receipt ${rno}`);
      addAuditLog({
        action: "HP_PAYMENT_DELETE",
        status: warnings.length ? "warning" : "success",
        req,
        sessionId: req.sessionId,
        details: `Deleted HP-${hp} Receipt #${rno}`,
      });
      return { ok: true, deleted: { receiptNo: rno, principal, interest, cc }, warnings };
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

/* ---------- EDITING AN EXISTING HP PAYMENT ROW ---------- */
app.put("/api/payments/:hp/:row", async (req, res) => {
  try {
    const rowNum = Number(req.params.row);
    if (!Number.isInteger(rowNum) || rowNum < 1) throw E(400, "Invalid row number");
    const b = req.body || {};
    const newRno = String(b.receiptNo ?? "").trim();
    if (!newRno || !/^[A-Za-z0-9-]{1,20}$/.test(newRno)) throw E(400, "Enter a valid receipt number");
    const newDate = isoOrThrow(b.date);
    const newDueDate = b.dueDate ? isoOrThrow(b.dueDate) : "";
    const newPrincipal = Number(b.principal) || 0;
    const newInterest = Number(b.interest) || 0;
    const newCc = Number(b.cc) || 0;
    const newMode = b.mode === "A/C" ? "A/C" : "Cash";
    const newBalance = b.balance !== undefined && b.balance !== null ? String(b.balance).trim() : "0";

    if (newPrincipal < 0 || newInterest < 0 || newCc < 0) {
      throw E(400, "Amounts cannot be negative");
    }
    const newTotal = Math.round((newPrincipal + newInterest + newCc) * 100) / 100;
    if (newTotal <= 0) throw E(400, "Total amount must be greater than 0");

    const out = await queue(async () => {
      const loc = await locate(req.params.hp);
      const c = parseCustomer(await readHp(loc));
      const target = c.payments.find((x) => x.row === rowNum);
      if (!target) throw E(404, `Row ${rowNum} was not found in this HP sheet`);
      if (c.payments.some((x) => x.row !== rowNum && x.rno === newRno)) {
        throw E(409, `Receipt ${newRno} is already entered in another row`);
      }

      const oldPrincipal = num(target.dflt);
      const oldInterest = Math.max(0, num(target.dueAmt) - oldPrincipal);
      const oldCc = num(target.penalty);
      const oldIso = isoOf(target.payDate);
      const oldRno = target.rno;
      const hp = String(hpNum(c.hpNo) || hpNum(req.params.hp)).replace(/\D/g, "");

      // 1) Update HP sheet row
      const hpReqs = buildEditCells({
        dueDate: newDueDate,
        principal: newPrincipal,
        interest: newInterest,
        receiptNo: newRno,
        date: newDate,
        balance: newBalance,
        cc: newCc,
        mode: newMode,
      }).map((x) => cellReq(loc.tab.sheetId, rowNum - 1, x.col, x));
      await send(loc.spreadsheetId, hpReqs);

      // 2) Best-effort sync to Daily Accounts, Monthly Asal & Vatti, and Late Fees
      const warnings = [];
      const nm = String(c.name || "").replace(/\s+/g, "").toUpperCase();
      const newPart = `HP-${hp} ${nm} (${target.sno} DUE) R.${newRno}${newMode === "Cash" ? "" : " (A/C)"}`;

      if (DAILY_ID) {
        try {
          if (oldIso && oldRno) await removeDaily(oldIso, hp, oldRno);
          await recordDaily(newDate, { kind: "hp", particulars: newPart, received: newTotal, paid: 0 });
        } catch (e) {
          console.error("edit daily:", e.message);
          warnings.push("Daily accounts: " + e.message);
        }
      }

      if (MONTHLY_ID) {
        const oldVatti = oldInterest + (CC_TO_VATTI ? oldCc : 0);
        const newVatti = newInterest + (CC_TO_VATTI ? newCc : 0);
        if (oldIso !== newDate || oldPrincipal !== newPrincipal || oldVatti !== newVatti) {
          try {
            if (oldIso) await removeMonthly(oldIso, oldPrincipal, oldVatti);
            await recordMonthly(newDate, newPrincipal, newVatti);
          } catch (e) {
            console.error("edit monthly:", e.message);
            warnings.push("Asal & vatti sheet: " + e.message);
          }
        }
      }

      if (LATEFEE_ID) {
        try {
          if (oldIso && oldRno && oldCc > 0) await removeLate(oldIso, oldRno);
          if (newCc > 0) {
            const late = lateFee(newDueDate, newDate, RULE);
            await recordLate({ hp: Number(hp), bill: newRno, date: newDate, days: late.days, amount: newCc });
          }
        } catch (e) {
          console.error("edit late fee:", e.message);
          warnings.push("Late fees sheet: " + e.message);
        }
      }

      if (MONTHLY_ACCOUNTS_ID) {
        try {
          if (oldIso !== newDate || oldInterest !== newInterest) {
            if (oldIso && oldInterest > 0) await syncMonthlyAccount(oldIso, { particulars: "INTEREST", incomeDelta: -oldInterest });
            if (newInterest > 0) await syncMonthlyAccount(newDate, { particulars: "INTEREST", incomeDelta: newInterest });
          }
          if (oldIso !== newDate || oldCc !== newCc) {
            if (oldIso && oldCc > 0) await syncMonthlyAccount(oldIso, { particulars: "LATE FEES", incomeDelta: -oldCc });
            if (newCc > 0) await syncMonthlyAccount(newDate, { particulars: "LATE FEES", incomeDelta: newCc });
          }
        } catch (e) {
          console.error("edit monthly accounts:", e.message);
          warnings.push("Monthly accounts: " + e.message);
        }
      }

      console.log(`Edited HP ${hp} row ${rowNum} (receipt ${oldRno} -> ${newRno})`);
      addAuditLog({
        action: "HP_PAYMENT_EDIT",
        status: warnings.length ? "warning" : "success",
        req,
        sessionId: req.sessionId,
        details: `Edited HP-${hp} row ${rowNum} (Receipt #${oldRno} → #${newRno}, ₹${newTotal})`,
      });
      return { ok: true, row: rowNum, receiptNo: newRno, warnings };
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

/* ---------- API: daily accounts ---------- */
const EMPTY_DAY = { exists: false, rows: [], bf: 0, totals: { received: 0, paid: 0 }, box: 0, bag: 0, ac: 0 };
const DEFAULT_DAILY_RECEIVED = [
  "GL INTEREST",
  "VL PROFIT",
  "GL DOCUMENT",
  "MONEY TRANSFER INCOME",
  "CHEETU RECEIVED",
  "CASH FROM BANK A/C",
  "DOCUMENT",
];
const DEFAULT_DAILY_PAID = [
  "RENT",
  "SALARY",
  "FLOWER",
  "EB BILL",
  "RECHARGE AIR FYBER",
  "DEPOSIT INTEREST PAID",
  "3 LAKHS COVER AMOUNT",
  "CHEETU COVER AMOUNT",
  "TEA & EXPENSES",
  "PETROL / DIESEL",
  "STAMP",
  "BANK A/C DEPOSIT",
];
let dailySugCache = { at: 0, key: "", data: null };

app.get("/api/daily/:date/suggestions", async (req, res) => {
  try {
    const iso = isoOrThrow(req.params.date);
    const cacheKey = iso.slice(0, 7);
    if (dailySugCache.data && dailySugCache.key === cacheKey && Date.now() - dailySugCache.at < 60000) {
      return res.json(dailySugCache.data);
    }

    let stats = { received: [], paid: [] };
    if (DAILY_ID) {
      try {
        const m = await monthTab(iso, false);
        const grids = [];
        if (m) grids.push(await readMonth(m.tab.title));
        // Also check previous month tab for richer history
        const tabs = m?.tabs || (await tabsOf(DAILY_ID));
        const prevName = MONTHS[(Number(iso.slice(5, 7)) + 10) % 12];
        const prevTab = tabs.find((t) => t.title === prevName);
        if (prevTab && prevTab.title !== m?.tab?.title) {
          grids.push(await readMonth(prevTab.title));
        }
        stats = collectDailyParticularsStats(grids);
      } catch {}
    }

    const mergeTop = (used, defaults) => {
      const out = [];
      const seen = new Set();
      for (const item of [...used, ...defaults]) {
        if (!seen.has(item)) {
          seen.add(item);
          out.push(item);
        }
        if (out.length >= 10) break;
      }
      return out;
    };

    const data = {
      received: mergeTop(stats.received, DEFAULT_DAILY_RECEIVED),
      paid: mergeTop(stats.paid, DEFAULT_DAILY_PAID),
    };
    dailySugCache = { at: Date.now(), key: cacheKey, data };
    res.json(data);
  } catch (e) { fail(res, e); }
});

app.get("/api/daily/:date/session", async (req, res) => {
  try {
    const iso = isoOrThrow(req.params.date);
    if (!DAILY_ID) return res.json({ hp: 0, dlIn: 0, dlOut: 0 });
    const m = await monthTab(iso, false);
    if (!m) return res.json({ hp: 0, dlIn: 0, dlOut: 0 });
    const g = await readMonth(m.tab.title);
    const b = parseBlocks(g).find((x) => x.iso === iso);
    if (!b) return res.json({ hp: 0, dlIn: 0, dlOut: 0 });
    const round = (n) => Math.round(n * 100) / 100;
    let hp = 0, dlIn = 0, dlOut = 0;
    for (const r of b.rows) {
      if (/^HP-/i.test(r.particulars)) hp += r.received;
      else if (/^DL-/i.test(r.particulars)) {
        dlIn += r.received;
        dlOut += r.paid;
      }
    }
    res.json({ hp: round(hp), dlIn: round(dlIn), dlOut: round(dlOut) });
  } catch (e) { fail(res, e); }
});

app.get("/api/daily/:date", async (req, res) => {
  try {
    const iso = isoOrThrow(req.params.date);
    const m = await monthTab(iso, false);
    if (!m) return res.json(EMPTY_DAY);
    const g = await readMonth(m.tab.title);
    const b = parseBlocks(g).find((x) => x.iso === iso);
    res.json(b ? summary(g, b, m.tab.title) : EMPTY_DAY);
  } catch (e) { fail(res, e); }
});

// Manual line: other received / paid items (rent, salary, DL loans, cheetu ...)
app.post("/api/daily", async (req, res) => {
  try {
    const b = req.body, iso = isoOrThrow(b.date);
    const received = Number(b.received) || 0, paid = Number(b.paid) || 0, particulars = String(b.particulars || "").trim().toUpperCase();
    if (!particulars) throw E(400, "Enter the particulars");
    if ((received > 0) === (paid > 0)) throw E(400, "Enter either a received or a paid amount");
    const saved = await queue(async () => {
      const r = await recordDaily(iso, { kind: "other", particulars, received, paid });
      const monthlyItem = classifyDailyForMonthly(particulars, received, paid);
      if (monthlyItem && MONTHLY_ACCOUNTS_ID) {
        try {
          await syncMonthlyAccount(iso, {
            particulars: monthlyItem.particulars,
            incomeDelta: monthlyItem.income,
            expensesDelta: monthlyItem.expenses,
          });
        } catch (e) {
          console.error("daily -> monthly accounts:", e.message);
        }
      }
      if (monthlyItem && norm(monthlyItem.particulars) === "DOCUMENT" && monthlyItem.income > 0 && DOCFEE_ID) {
        try {
          await recordDocFee(iso, { amount: monthlyItem.income });
        } catch (e) {
          console.error("daily -> doc fees:", e.message);
        }
      }
      return r;
    });
    dailySugCache.at = 0;
    addAuditLog({
      action: "DAILY_ENTRY",
      status: "success",
      req,
      sessionId: req.sessionId,
      details: `${iso}: ${particulars} (${received > 0 ? `Received ₹${received}` : `Paid ₹${paid}`})`,
    });
    res.json({ ok: true, ...saved });
  } catch (e) { fail(res, e); }
});

// BAG AMOUNT of the day (counted cash in the bag)
app.post("/api/daily/bag", async (req, res) => {
  try {
    const iso = isoOrThrow(req.body.date), amount = Number(req.body.amount);
    if (!(amount >= 0)) throw E(400, "Enter the bag amount");
    await queue(async () => {
      const m = await monthTab(iso, false);
      if (!m) throw E(404, "No entries for this day yet");
      const plan = await planBag({ sheetId: m.tab.sheetId }, await readMonth(m.tab.title), iso, amount);
      await send(DAILY_ID, plan.requests);
    });
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

/* ---------- API: monthly accounts sheet ---------- */
app.get("/api/monthly/:ym", async (req, res) => {
  try {
    const m = /^(\d{4})-(\d{2})$/.exec(req.params.ym);
    if (!m) throw E(400, "Invalid month");
    if (!MONTHLY_ACCOUNTS_ID) throw E(400, "MONTHLY_ACCOUNTS_SHEET_ID is not set in .env");

    const year = m[1];
    const monthIdx = Number(m[2]) - 1;
    const monthName = MONTHS[monthIdx];

    const tabs = await tabsOf(MONTHLY_ACCOUNTS_ID);
    const tab = findYearTab(tabs, year);
    if (!tab) {
      throw E(404, `No tab named "${year}" in the Monthly Accounts workbook.`);
    }

    const g = await read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600");
    const blocks = parseMonthlyAccountsYear(g);
    let current = blocks.find((b) => b.monthIdx === monthIdx) || null;

    // Reconcile with live source sheets (Asal & Vatti, DL Interest, Late Fees, Daily Book)
    // so previous entries made before Monthly Accounts auto-sync are always included without double-counting.
    const round = (n) => Math.round(n * 100) / 100;
    const monthPrefix = `${year}-${String(monthIdx + 1).padStart(2, "0")}-`;

    let liveHpVatti = 0;
    if (MONTHLY_ID) {
      try {
        const mTab = await monthlyTab(year);
        const mg = await read(MONTHLY_ID, mTab.title, "A1:H800");
        const ms = monthlySummary(parseMonth(mg, monthIdx, null));
        liveHpVatti = ms.totals.vatti || 0;
      } catch {}
    }

    let liveDlInterest = 0;
    if (DL_INTEREST_ID) {
      try {
        const dTab = await dlInterestTab(year);
        const dg = await read(DL_INTEREST_ID, dTab.title, "A1:P800");
        const db = parseDlInterest(dg, monthIdx);
        for (const r of db.rows) liveDlInterest += num(dg[r.r]?.[db.cols.total]);
        liveDlInterest = round(liveDlInterest);
      } catch {}
    }

    let liveLateFees = 0;
    if (LATEFEE_ID) {
      try {
        const lfTabs = await tabsOf(LATEFEE_ID);
        const lfTab = findYearTab(lfTabs, year);
        if (lfTab) {
          const lg = await read(LATEFEE_ID, lfTab.title, "A1:H600");
          const lb = parseLate(lg, monthIdx, false);
          if (lb) liveLateFees = lateSummary(lg, lb, monthIdx).totals.amount || 0;
        }
      } catch {}
    }

    let liveDocFees = 0;
    if (DOCFEE_ID) {
      try {
        const dfTabs = await tabsOf(DOCFEE_ID);
        const dfTab = findYearTab(dfTabs, year);
        if (dfTab) {
          const dg = await read(DOCFEE_ID, dfTab.title, "A1:F600");
          const dfParsed = parseDocFeesMonth(dg, monthIdx);
          if (dfParsed) liveDocFees = dfParsed.totalAmount || 0;
        }
      } catch {}
    }

    const dailyMap = new Map(); // norm(part) -> { particulars, income, expenses }
    if (DAILY_ID) {
      try {
        const dTabs = await tabsOf(DAILY_ID);
        const monthNames = monthName === "FEBRUARY" ? ["FEBRUARY", "FEBUARY"] : [monthName];
        const dTab = dTabs.find((t) => monthNames.includes(norm(t.title)));
        if (dTab) {
          const dg = await readMonth(dTab.title);
          for (const b of parseBlocks(dg)) {
            if (!b.iso || !b.iso.startsWith(monthPrefix)) continue;
            for (const r of b.rows) {
              const cls = classifyDailyForMonthly(r.particulars, r.received, r.paid);
              if (!cls) continue;
              const k = norm(cls.particulars);
              const prev = dailyMap.get(k) || { particulars: cls.particulars, income: 0, expenses: 0 };
              prev.income = round(prev.income + cls.income);
              prev.expenses = round(prev.expenses + cls.expenses);
              dailyMap.set(k, prev);
            }
          }
        }
      } catch {}
    }

    // Merge source-sheet totals into current month's items using Math.max
    const mergedItems = (current?.items || []).map((it) => ({ ...it }));
    const upsertMax = (particulars, inc, exp) => {
      const k = norm(particulars);
      const hit = mergedItems.find((x) => norm(x.particulars) === k);
      if (hit) {
        if (inc > hit.income) hit.income = inc;
        if (exp > hit.expenses) hit.expenses = exp;
      } else if (inc > 0 || exp > 0) {
        mergedItems.push({ particulars, income: inc, expenses: exp });
      }
    };

    if (liveHpVatti > 0) upsertMax("INTEREST", liveHpVatti, 0);
    if (liveDlInterest > 0) upsertMax("DL INTEREST", liveDlInterest, 0);
    if (liveLateFees > 0) upsertMax("LATE FEES", liveLateFees, 0);
    if (liveDocFees > 0) upsertMax("DOCUMENT", liveDocFees, 0);
    for (const dItem of dailyMap.values()) {
      upsertMax(dItem.particulars, dItem.income, dItem.expenses);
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

    for (const it of mergedItems) {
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

    hpInterest = round(hpInterest);
    dlInterest = round(dlInterest);
    glInterest = round(glInterest);
    vlInterest = round(vlInterest);
    documentIncome = round(documentIncome);
    lateFees = round(lateFees);
    miscIncome = round(miscIncome);
    const otherIncome = round(lateFees + glInterest + vlInterest + miscIncome);
    totalIncome = round(totalIncome);
    totalExpenses = round(Math.max(totalExpenses, current?.expenses || 0));
    const profit = round(totalIncome - totalExpenses);

    const yearlyMonths = blocks.map((b) => {
      if (b.monthIdx !== monthIdx) {
        return {
          monthIdx: b.monthIdx,
          month: b.month,
          title: b.title,
          hpInterest: b.hpInterest,
          dlInterest: b.dlInterest,
          glInterest: b.glInterest,
          vlInterest: b.vlInterest,
          documentIncome: b.documentIncome,
          lateFees: b.lateFees,
          otherIncome: b.otherIncome,
          totalIncome: b.totalIncome,
          expenses: b.expenses,
          profit: b.profit,
        };
      }
      return {
        monthIdx: b.monthIdx,
        month: b.month,
        title: b.title,
        hpInterest,
        dlInterest,
        glInterest,
        vlInterest,
        documentIncome,
        lateFees,
        otherIncome,
        totalIncome,
        expenses: totalExpenses,
        profit,
      };
    });

    const hasAnyData = Boolean(current) || mergedItems.length > 0;

    res.json({
      month: monthName,
      year,
      summary: hasAnyData
        ? {
            exists: true,
            title: current?.title || `${monthName} ${year}`,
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
            coverKaasu: current?.coverKaasu || 0,
            finalProfit: current?.finalProfit ?? null,
            items: mergedItems,
          }
        : {
            exists: false,
            title: monthName,
            hpInterest: 0,
            dlInterest: 0,
            glInterest: 0,
            vlInterest: 0,
            documentIncome: 0,
            lateFees: 0,
            miscIncome: 0,
            otherIncome: 0,
            totalIncome: 0,
            expenses: 0,
            profit: 0,
            coverKaasu: 0,
            finalProfit: null,
            items: [],
          },
      yearlyMonths,
    });
  } catch (e) { fail(res, e); }
});

app.post("/api/monthly/entry", async (req, res) => {
  try {
    if (!MONTHLY_ACCOUNTS_ID) throw E(400, "MONTHLY_ACCOUNTS_SHEET_ID is not set in .env");
    const b = req.body || {};
    const m = /^(\d{4})-(\d{2})$/.exec(String(b.ym || "").trim());
    if (!m) throw E(400, "Invalid month (expected YYYY-MM)");
    const year = m[1];
    const monthIdx = Number(m[2]) - 1;
    const particulars = String(b.particulars || "").trim().toUpperCase();
    const income = Number(b.income) || 0;
    const expenses = Number(b.expenses) || 0;

    if (!particulars) throw E(400, "Enter the particulars description");
    if ((income > 0) === (expenses > 0) || income < 0 || expenses < 0) {
      throw E(400, "Enter either an income or an expenses amount (> 0)");
    }

    const out = await queue(async () => {
      const tabs = await tabsOf(MONTHLY_ACCOUNTS_ID);
      const tab = findYearTab(tabs, year);
      if (!tab) throw E(404, `No tab named "${year}" in the Monthly Accounts workbook.`);
      const [g, f] = await Promise.all([
        read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600"),
        read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600", "FORMULA"),
      ]);
      const plan = planMonthlyAccountEntry(tab.sheetId, g, f, monthIdx, { particulars, income, expenses });
      await send(MONTHLY_ACCOUNTS_ID, plan.requests);
      let docFeeRow = null;
      let docFeeWarning = null;
      if (DOCFEE_ID && income > 0 && /\b(DOCUMENT|HP\s*DOC|DOC\s*CHARGES?)\b/i.test(particulars)) {
        try {
          const todayIso = istTodayIso();
          const rawDate = String(b.docDate || "").trim();
          const docIso = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
            ? rawDate
            : todayIso.startsWith(b.ym)
              ? todayIso
              : `${b.ym}-01`;
          const docRes = await recordDocFee(docIso, {
            hp: b.docHp || "-",
            rhp: b.docRhp || "-",
            amount: income,
          });
          if (docRes && docRes.row) docFeeRow = docRes.row;
        } catch (e) {
          console.error("monthly entry -> doc fees:", e.message);
          docFeeWarning = e.message;
        }
      }
      return { ok: true, month: MONTHS[monthIdx], year, row: plan.row, action: plan.action, docFeeRow, docFeeWarning };
    });

    addAuditLog({
      action: "MONTHLY_ACCOUNT_ENTRY",
      status: "success",
      req,
      sessionId: req.sessionId,
      details: `${b.ym}: ${particulars} (${income > 0 ? `Income ₹${income}` : `Expense ₹${expenses}`})`,
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

app.put("/api/monthly/entry", async (req, res) => {
  try {
    if (!MONTHLY_ACCOUNTS_ID) throw E(400, "MONTHLY_ACCOUNTS_SHEET_ID is not set in .env");
    const b = req.body || {};
    const m = /^(\d{4})-(\d{2})$/.exec(String(b.ym || "").trim());
    if (!m) throw E(400, "Invalid month (expected YYYY-MM)");
    const year = m[1];
    const monthIdx = Number(m[2]) - 1;
    const row = b.row ? Number(b.row) : null;
    const oldParticulars = String(b.oldParticulars || "").trim().toUpperCase();
    const particulars = String(b.particulars || "").trim().toUpperCase();
    const income = Number(b.income) || 0;
    const expenses = Number(b.expenses) || 0;

    if (!particulars) throw E(400, "Enter the particulars description");
    if (income < 0 || expenses < 0) throw E(400, "Amounts cannot be negative");
    if (income > 0 && expenses > 0) throw E(400, "Enter either an income or an expenses amount, not both");

    const out = await queue(async () => {
      const tabs = await tabsOf(MONTHLY_ACCOUNTS_ID);
      const tab = findYearTab(tabs, year);
      if (!tab) throw E(404, `No tab named "${year}" in the Monthly Accounts workbook.`);
      const [g, f] = await Promise.all([
        read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600"),
        read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600", "FORMULA"),
      ]);
      const plan = planMonthlyAccountUpdate(tab.sheetId, g, f, monthIdx, {
        row,
        oldParticulars,
        particulars,
        income,
        expenses,
      });
      await send(MONTHLY_ACCOUNTS_ID, plan.requests);
      return { ok: true, month: MONTHS[monthIdx], year, row: plan.row, action: plan.action, particulars: plan.particulars || particulars };
    });

    addAuditLog({
      action: "MONTHLY_ACCOUNT_EDIT",
      status: "success",
      req,
      sessionId: req.sessionId,
      details: `${b.ym}: ${particulars} (${income > 0 ? `Income ₹${income}` : expenses > 0 ? `Expense ₹${expenses}` : "₹0"})`,
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

app.delete("/api/monthly/entry", async (req, res) => {
  try {
    if (!MONTHLY_ACCOUNTS_ID) throw E(400, "MONTHLY_ACCOUNTS_SHEET_ID is not set in .env");
    const b = req.body || {};
    const m = /^(\d{4})-(\d{2})$/.exec(String(b.ym || "").trim());
    if (!m) throw E(400, "Invalid month (expected YYYY-MM)");
    const year = m[1];
    const monthIdx = Number(m[2]) - 1;
    const row = b.row ? Number(b.row) : null;
    const particulars = String(b.particulars || "").trim().toUpperCase();
    if (!row && !particulars) throw E(400, "Missing row or particulars to delete");

    const out = await queue(async () => {
      const tabs = await tabsOf(MONTHLY_ACCOUNTS_ID);
      const tab = findYearTab(tabs, year);
      if (!tab) throw E(404, `No tab named "${year}" in the Monthly Accounts workbook.`);
      const g = await read(MONTHLY_ACCOUNTS_ID, tab.title, "A1:E600");
      const plan = planMonthlyAccountDelete(tab.sheetId, g, monthIdx, { row, particulars });
      await send(MONTHLY_ACCOUNTS_ID, plan.requests);
      return { ok: true, month: MONTHS[monthIdx], year, row: plan.row, particulars: plan.particulars };
    });

    addAuditLog({
      action: "MONTHLY_ACCOUNT_DELETE",
      status: "success",
      req,
      sessionId: req.sessionId,
      details: `${b.ym}: Deleted ${out.particulars} (row ${out.row})`,
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

/* ---------- API: late fees sheet ---------- */
app.get("/api/latefees/:ym", async (req, res) => {
  try {
    const m = /^(\d{4})-(\d{2})$/.exec(req.params.ym);
    if (!m) throw E(400, "Invalid month");
    if (!LATEFEE_ID) throw E(400, "LATEFEE_SHEET_ID is not set in .env");
    const monthIdx = Number(m[2]) - 1;
    const year = m[1];
    const tabs = await tabsOf(LATEFEE_ID);
    let tab = findYearTab(tabs, year);
    if (!tab && tabs.length === 1) tab = tabs[0];
    if (!tab) {
      return res.json({
        month: MONTHS[monthIdx],
        exists: false,
        noTab: true,
        tabName: year,
        rows: [],
        totals: { amount: 0, count: 0, avgDays: 0 },
      });
    }
    const g = await read(LATEFEE_ID, tab.title, "A1:H600");
    const parsed = parseLate(g, monthIdx, false);
    res.json(lateSummary(g, parsed, monthIdx));
  } catch (e) { fail(res, e); }
});

/* ---------- DAILY LOAN (DL) HELPERS & API ---------- */
async function locateDl(input) {
  if (!DL_ID) throw E(400, "DL_SHEET_ID is not set in .env");
  const parsed = parseDlInput(input);
  if (!parsed) throw E(400, "Enter a valid DL number (e.g. 8 or 18(2))");
  const tabs = await tabsOf(DL_ID);
  const tab = tabs.find((t) => parseDlInput(t.title)?.mainNo === parsed.mainNo);
  if (!tab) throw E(404, `No tab found for DL-${parsed.mainNo} in DL DETAILS`);
  return { parsed, tab };
}
const readDl = (tab) => read(DL_ID, tab.title, "A1:R120");

async function dlInterestTab(year) {
  if (!DL_INTEREST_ID) throw E(400, "DL_INTEREST_SHEET_ID is not set in .env");
  const tabs = await tabsOf(DL_INTEREST_ID);
  const tab = tabs.find((t) => t.title.trim() === String(year) || t.title.includes(String(year)));
  if (!tab) throw E(404, `No tab named "${year}" in the DL - INTEREST workbook`);
  return tab;
}

async function recordDlInterest(iso, dlLabel, oldDl, name, interest) {
  const tab = await dlInterestTab(iso.slice(0, 4));
  const [g, f] = await Promise.all([
    read(DL_INTEREST_ID, tab.title, "A1:P800"),
    read(DL_INTEREST_ID, tab.title, "A1:P800", "FORMULA"),
  ]);
  const b = parseDlInterest(g, Number(iso.slice(5, 7)) - 1);
  const plan = dlInterestRequests(tab.sheetId, g, f, b, dlLabel, oldDl, name, interest);
  await send(DL_INTEREST_ID, plan.requests);
  return { row: plan.row, col: plan.col };
}

async function removeDlInterest(iso, dlLabel, oldDl, interest) {
  const tab = await dlInterestTab(iso.slice(0, 4)).catch(() => null);
  if (!tab) return false;
  const g = await read(DL_INTEREST_ID, tab.title, "A1:P800");
  const plan = dlInterestRemoveRequests(tab.sheetId, g, parseDlInterest(g, Number(iso.slice(5, 7)) - 1), dlLabel, oldDl, interest);
  if (!plan) return false;
  await send(DL_INTEREST_ID, plan.requests);
  return true;
}

async function removeDlDaily(iso, dlLabel, direction, amount) {
  const m = await monthTab(iso, false);
  if (!m) return false;
  const plan = planDlDelete({ sheetId: m.tab.sheetId }, await readMonth(m.tab.title), iso, dlLabel, direction, amount);
  if (!plan) return false;
  await send(DAILY_ID, plan.requests);
  return true;
}

let dlDirCache = { at: 0, list: [] };
app.get("/api/dl", async (_req, res) => {
  try {
    if (!DL_ID) throw E(400, "DL_SHEET_ID is not set in .env");
    if (Date.now() - dlDirCache.at < 30000 && dlDirCache.list.length) return res.json({ list: dlDirCache.list });
    const tabs = (await tabsOf(DL_ID)).filter((t) => parseDlInput(t.title));
    const ranges = tabs.map((t) => `'${t.title}'!A1:R12`);
    const { data } = await retry(() => sheets.spreadsheets.values.batchGet({ spreadsheetId: DL_ID, ranges }));
    const list = [];
    (data.valueRanges || []).forEach((vr, i) => {
      const g = vr.values || [];
      try {
        for (const blk of findDlBlocks(g)) {
          list.push({
            key: blk.key,
            dlNo: blk.dlNo,
            name: blk.name,
            tab: tabs[i].title,
            phone: blk.phones[0] || "",
            baseAmount: blk.baseAmount,
          });
        }
      } catch {
        list.push({ key: parseDlInput(tabs[i].title)?.label || tabs[i].title, dlNo: tabs[i].title, name: "", tab: tabs[i].title });
      }
    });
    list.sort((a, b) => Number(parseDlInput(a.key)?.mainNo || 0) - Number(parseDlInput(b.key)?.mainNo || 0));
    dlDirCache = { at: Date.now(), list };
    res.json({ list });
  } catch (e) { fail(res, e); }
});

app.get("/api/dl/:dl", async (req, res) => {
  try {
    const { parsed, tab } = await locateDl(req.params.dl);
    const g = await readDl(tab);
    res.json(parseDlCustomer(g, parsed.key));
  } catch (e) { fail(res, e); }
});

app.post("/api/dl/transactions", async (req, res) => {
  try {
    const b = req.body;
    const dateIso = isoOrThrow(b.date);
    const mode = b.mode === "A/C" ? "A/C" : "Cash";
    const closeRow = b.closeRow ? Number(b.closeRow) : null;
    const hasClose = !!closeRow;
    const closePrincipalInput = b.closeAmount !== undefined && b.closeAmount !== null && b.closeAmount !== "" ? Number(b.closeAmount) : null;
    const interest = Number(b.interest) || 0;
    const returnAmount = Number(b.returnAmount) || 0;

    if (!hasClose && returnAmount <= 0) throw E(400, "Either close an active loan or enter a return / new loan amount");
    if (interest < 0 || returnAmount < 0 || (closePrincipalInput !== null && closePrincipalInput < 0)) {
      throw E(400, "Amounts cannot be negative");
    }

    const out = await queue(async () => {
      const { parsed, tab } = await locateDl(b.dlNo);
      const g = await readDl(tab);
      const dl = parseDlCustomer(g, parsed.key);

      let closeEntry = null;
      let closeAmount = 0;
      let totalReceived = 0;
      if (hasClose) {
        closeEntry = dl.entries.find((x) => x.row === closeRow);
        if (!closeEntry) throw E(404, `Row ${closeRow} was not found in ${dl.dlNo}`);
        if (!closeEntry.isOpen) throw E(409, `Loan #${closeEntry.sno} (row ${closeRow}) is already closed`);
        closeAmount = closePrincipalInput !== null ? closePrincipalInput : closeEntry.amount;
        if (closeAmount + interest <= 0) throw E(400, "Closing received amount (principal + interest) must be greater than 0");
        totalReceived = Math.round((closeAmount + interest) * 100) / 100;
      }

      // 1) Primary write: DL DETAILS sheet
      const dlReqs = buildDlTransactionReqs(tab.sheetId, tab.rowCount, dl, {
        closeEntry,
        closeAmount,
        interest,
        returnAmount,
        dateIso,
      });
      try {
        await send(DL_ID, dlReqs);
        dlDirCache.at = 0;
      } catch (e) {
        console.error("DL sheet write failed:", JSON.stringify(dlReqs));
        throw Object.assign(new Error(`The DL sheet could not be written (${e.message}). Nothing was saved, please try again.`), { status: 502 });
      }

      // 2) Secondary writes: Daily Accounts + DL - INTEREST
      const warnings = [];
      const cleanName = String(dl.name || "").replace(/\s+/g, " ").trim().toUpperCase();
      const modeTag = mode === "Cash" ? "" : " (A/C)";

      if (DAILY_ID) {
        if (hasClose && totalReceived > 0) {
          try {
            await recordDaily(dateIso, {
              kind: "other",
              particulars: `DL-${dl.dlLabel} RECEIVED ${cleanName}${modeTag}`,
              received: totalReceived,
              paid: 0,
            });
          } catch (e) {
            console.error("daily DL received:", e.message);
            warnings.push("Daily accounts (Received): " + e.message);
          }
        }
        if (returnAmount > 0) {
          try {
            await recordDaily(dateIso, {
              kind: "other",
              particulars: `DL-${dl.dlLabel} PAID ${cleanName}${modeTag}`,
              received: 0,
              paid: returnAmount,
            });
          } catch (e) {
            console.error("daily DL paid:", e.message);
            warnings.push("Daily accounts (Paid): " + e.message);
          }
        }
      }

      if (DL_INTEREST_ID && hasClose && interest > 0) {
        try {
          await recordDlInterest(dateIso, dl.dlLabel, dl.oldDl, cleanName, interest);
        } catch (e) {
          console.error("DL interest:", e.message);
          warnings.push("DL Interest sheet: " + e.message);
        }
      }
      if (MONTHLY_ACCOUNTS_ID && hasClose && interest > 0) {
        try {
          await syncMonthlyAccount(dateIso, { particulars: "DL INTEREST", incomeDelta: interest });
        } catch (e) {
          console.error("DL -> monthly accounts:", e.message);
          warnings.push("Monthly accounts (DL Interest): " + e.message);
        }
      }

      const activeBalanceAfter = Math.round((dl.activeBalance - (hasClose ? closeEntry.amount : 0) + returnAmount) * 100) / 100;
      console.log(`Saved DL-${dl.dlLabel}: closed=${hasClose ? totalReceived : 0}, issued=${returnAmount}`);
      addAuditLog({
        action: "DL_TRANSACTION",
        status: warnings.length ? "warning" : "success",
        req,
        sessionId: req.sessionId,
        details: `DL-${dl.dlLabel}: Received ₹${hasClose ? totalReceived : 0}, Paid ₹${returnAmount}`,
      });
      return {
        ok: true,
        closed: hasClose ? { row: closeEntry.row, sno: closeEntry.sno, principal: closeAmount, interest, total: totalReceived } : null,
        issued: returnAmount > 0 ? { row: dl.next.row, sno: dl.next.sno, amount: returnAmount } : null,
        activeBalanceAfter,
        warnings,
      };
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

app.delete("/api/dl/:dl/latest", async (req, res) => {
  try {
    const out = await queue(async () => {
      const { parsed, tab } = await locateDl(req.params.dl);
      const g = await readDl(tab);
      const dl = parseDlCustomer(g, parsed.key);
      const last = dl.entries[dl.entries.length - 1];
      if (!last) throw E(404, `${dl.dlNo} has no entries to delete`);

      // 1) Undo in DL DETAILS sheet
      await send(DL_ID, buildDlUndoReqs(tab.sheetId, dl, last));
      dlDirCache.at = 0;

      // 2) Undo in Daily Accounts & DL - INTEREST
      const warnings = [];
      const step = async (label, enabled, fn) => {
        if (!enabled) return;
        try {
          if (!(await fn())) warnings.push(`${label}: matching line not found (already removed?)`);
        } catch (e) {
          console.error(label + ":", e.message);
          warnings.push(`${label}: ${e.message}`);
        }
      };

      if (last.isOpen) {
        const iso = isoOf(last.issueDate);
        if (!iso) warnings.push("Issue date could not be parsed, so Daily Accounts was not updated");
        else await step("Daily accounts (Paid)", DAILY_ID, () => removeDlDaily(iso, dl.dlLabel, "PAID", last.amount));
      } else {
        const iso = isoOf(last.closedDate);
        const recTotal = last.total || (last.amount + last.interest);
        if (!iso) warnings.push("Closed date could not be parsed, so Daily Accounts & DL Interest were not updated");
        else {
          await step("Daily accounts (Received)", DAILY_ID && recTotal > 0, () => removeDlDaily(iso, dl.dlLabel, "RECEIVED", recTotal));
          await step("DL Interest sheet", DL_INTEREST_ID && last.interest > 0, () => removeDlInterest(iso, dl.dlLabel, dl.oldDl, last.interest));
          if (MONTHLY_ACCOUNTS_ID && last.interest > 0) {
            await step("Monthly accounts (DL Interest)", true, () => syncMonthlyAccount(iso, { particulars: "DL INTEREST", incomeDelta: -last.interest }));
          }
        }
      }

      console.log(`Undid latest DL-${dl.dlLabel} row ${last.row} (${last.isOpen ? "issued" : "closed"})`);
      addAuditLog({
        action: "DL_UNDO",
        status: warnings.length ? "warning" : "success",
        req,
        sessionId: req.sessionId,
        details: `Undid DL-${dl.dlLabel} row ${last.row} (${last.isOpen ? "removed_issue" : "reopened_closed"})`,
      });
      return {
        ok: true,
        action: last.isOpen ? "removed_issue" : "reopened_closed",
        entry: last,
        warnings,
      };
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

app.put("/api/dl/:dl/:row", async (req, res) => {
  try {
    const rowNum = Number(req.params.row);
    if (!Number.isInteger(rowNum) || rowNum < 1) throw E(400, "Invalid row number");
    const b = req.body || {};
    const newIssueIso = isoOrThrow(b.issueDate);
    const newClosedIso = b.closedDate ? isoOrThrow(b.closedDate) : "";
    const newAmount = Number(b.amount) || 0;
    const newInterest = newClosedIso ? (Number(b.interest) || 0) : 0;
    const newMode = b.mode === "A/C" ? "A/C" : "Cash";

    if (newAmount <= 0) throw E(400, "Loan amount must be greater than 0");
    if (newInterest < 0) throw E(400, "Interest cannot be negative");

    const out = await queue(async () => {
      const { parsed, tab } = await locateDl(req.params.dl);
      const g = await readDl(tab);
      const dl = parseDlCustomer(g, parsed.key);
      const target = dl.entries.find((x) => x.row === rowNum);
      if (!target) throw E(404, `Row ${rowNum} was not found in ${dl.dlNo}`);

      const oldIssueIso = isoOf(target.issueDate);
      const oldClosedIso = target.isOpen ? "" : isoOf(target.closedDate);
      const oldAmount = Number(target.amount) || 0;
      const oldInterest = target.isOpen ? 0 : (Number(target.interest) || 0);
      const oldTotal = target.isOpen ? 0 : (Number(target.total) || (oldAmount + oldInterest));
      const newTotal = newClosedIso ? Math.round((newAmount + newInterest) * 100) / 100 : 0;

      // 1) Update DL DETAILS row
      await send(DL_ID, buildDlEditReqs(tab.sheetId, dl, rowNum - 1, {
        issueDateIso: newIssueIso,
        amount: newAmount,
        interest: newInterest,
        closedDateIso: newClosedIso,
      }));
      dlDirCache.at = 0;

      // 2) Best-effort sync to Daily Accounts & DL - INTEREST
      const warnings = [];
      const cleanName = String(dl.name || "").replace(/\s+/g, " ").trim().toUpperCase();
      const modeTag = newMode === "Cash" ? "" : " (A/C)";

      if (DAILY_ID) {
        if (oldIssueIso !== newIssueIso || oldAmount !== newAmount) {
          try {
            if (oldIssueIso && oldAmount > 0) await removeDlDaily(oldIssueIso, dl.dlLabel, "PAID", oldAmount);
            await recordDaily(newIssueIso, {
              kind: "other",
              particulars: `DL-${dl.dlLabel} PAID ${cleanName}${modeTag}`,
              received: 0,
              paid: newAmount,
            });
          } catch (e) {
            console.error("edit DL daily paid:", e.message);
            warnings.push("Daily accounts (Paid): " + e.message);
          }
        }
        if (oldClosedIso !== newClosedIso || oldTotal !== newTotal) {
          try {
            if (oldClosedIso && oldTotal > 0) await removeDlDaily(oldClosedIso, dl.dlLabel, "RECEIVED", oldTotal);
            if (newClosedIso && newTotal > 0) {
              await recordDaily(newClosedIso, {
                kind: "other",
                particulars: `DL-${dl.dlLabel} RECEIVED ${cleanName}${modeTag}`,
                received: newTotal,
                paid: 0,
              });
            }
          } catch (e) {
            console.error("edit DL daily received:", e.message);
            warnings.push("Daily accounts (Received): " + e.message);
          }
        }
      }

      if (DL_INTEREST_ID && (oldClosedIso !== newClosedIso || oldInterest !== newInterest)) {
        try {
          if (oldClosedIso && oldInterest > 0) await removeDlInterest(oldClosedIso, dl.dlLabel, dl.oldDl, oldInterest);
          if (newClosedIso && newInterest > 0) await recordDlInterest(newClosedIso, dl.dlLabel, dl.oldDl, cleanName, newInterest);
        } catch (e) {
          console.error("edit DL interest:", e.message);
          warnings.push("DL Interest sheet: " + e.message);
        }
      }
      if (MONTHLY_ACCOUNTS_ID && (oldClosedIso !== newClosedIso || oldInterest !== newInterest)) {
        try {
          if (oldClosedIso && oldInterest > 0) await syncMonthlyAccount(oldClosedIso, { particulars: "DL INTEREST", incomeDelta: -oldInterest });
          if (newClosedIso && newInterest > 0) await syncMonthlyAccount(newClosedIso, { particulars: "DL INTEREST", incomeDelta: newInterest });
        } catch (e) {
          console.error("edit DL -> monthly accounts:", e.message);
          warnings.push("Monthly accounts (DL Interest): " + e.message);
        }
      }

      console.log(`Edited DL-${dl.dlLabel} row ${rowNum}`);
      addAuditLog({
        action: "DL_EDIT",
        status: warnings.length ? "warning" : "success",
        req,
        sessionId: req.sessionId,
        details: `Edited DL-${dl.dlLabel} row ${rowNum} (₹${newAmount}${newClosedIso ? `, Closed ${newClosedIso}, Int ₹${newInterest}` : ", OPEN"})`,
      });
      return { ok: true, row: rowNum, warnings };
    });
    res.json(out);
  } catch (e) { fail(res, e); }
});

/* ---------- SETTINGS: AUDIT LOGS, SESSIONS & BACKUP ---------- */
app.get("/api/settings/audit", (req, res) => {
  try {
    res.json(getAuditSnapshot(req.sessionId));
  } catch (e) { fail(res, e); }
});

app.post("/api/settings/sessions/:id/revoke", (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    if (!id) throw E(400, "Session ID is required");
    if (id === req.sessionId) throw E(400, "Use Logout to sign out of the current device");
    const ok = revokeSession(id);
    if (!ok) throw E(404, "Session not found");
    addAuditLog({
      action: "SESSION_REVOKED",
      status: "warning",
      req,
      sessionId: req.sessionId,
      details: `Signed out remote device session (${id.slice(0, 8)}…)`,
    });
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

app.post("/api/settings/sessions/revoke-others", (req, res) => {
  try {
    const count = revokeOtherSessions(req.sessionId);
    addAuditLog({
      action: "REVOKE_OTHER_SESSIONS",
      status: "warning",
      req,
      sessionId: req.sessionId,
      details: `Signed out ${count} other active device(s)`,
    });
    res.json({ ok: true, revokedCount: count });
  } catch (e) { fail(res, e); }
});

app.get("/api/settings/backup/export", async (req, res) => {
  try {
    const targets = await collectBackupTargets({
      listFiles,
      env: {
        ID,
        FOLDER,
        DAILY_ID,
        MONTHLY_ID,
        MONTHLY_ACCOUNTS_ID,
        DOCFEE_ID,
        LATEFEE_ID,
        DL_ID,
        DL_INTEREST_ID,
      },
    });
    if (!targets.length) throw E(400, "No Google Sheets are configured in .env to back up.");
    const result = await exportFullBackupZip({ drive, sheets, retry, targets });
    const sizeMb = (result.buffer.length / (1024 * 1024)).toFixed(2);
    addAuditLog({
      action: "BACKUP_EXPORT",
      status: result.errors.length ? "warning" : "success",
      req,
      sessionId: req.sessionId,
      details: `Exported ${result.workbookCount} workbook(s) (${sizeMb} MB)${result.errors.length ? `, ${result.errors.length} warning(s)` : ""}`,
    });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
    res.setHeader("X-Backup-Filename", result.filename);
    res.send(result.buffer);
  } catch (e) { fail(res, e); }
});

app.post("/api/settings/backup/preview", async (req, res) => {
  try {
    const b64 = String(req.body?.zipBase64 || "").trim();
    if (!b64) throw E(400, "Backup ZIP data is required");
    const zipBuffer = Buffer.from(b64, "base64");
    const preview = await previewBackupZip(zipBuffer);
    res.json(preview);
  } catch (e) { fail(res, e); }
});

app.post("/api/settings/backup/import", async (req, res) => {
  try {
    const b64 = String(req.body?.zipBase64 || "").trim();
    const spreadsheetIds = Array.isArray(req.body?.spreadsheetIds) ? req.body.spreadsheetIds : null;
    if (!b64) throw E(400, "Backup ZIP data is required");
    const zipBuffer = Buffer.from(b64, "base64");

    const out = await queue(() =>
      restoreBackupZip({
        zipBuffer,
        spreadsheetIds,
        sheets,
        retry,
        clearCaches: () => {
          tabCache.clear();
          cache = { at: 0, files: [] };
          dlDirCache = { at: 0, list: [] };
        },
      })
    );

    addAuditLog({
      action: "BACKUP_IMPORT",
      status: out.warnings.length ? "warning" : "success",
      req,
      sessionId: req.sessionId,
      details: `Restored ${out.restoredCount}/${out.totalSelected} workbook(s) from ZIP`,
    });
    res.json({ ok: true, ...out });
  } catch (e) { fail(res, e); }
});

app.use((err, req, res, next) => {
  if (!err) return next();
  const status = Number(err.status || err.statusCode) || 500;
  res.status(status).json({ error: err.message || "Internal server error" });
});

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Backend running on http://0.0.0.0:${PORT}`);
});