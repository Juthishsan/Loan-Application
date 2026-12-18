import { useEffect, useState } from "react";
import { getMonthly, addMonthlyEntry, updateMonthlyEntry, deleteMonthlyEntry } from "../services/api.js";

const inr = (v) => "₹ " + (Number(v) || 0).toLocaleString("en-IN");
const currentYm = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 7);
};

const INCOME_SHORTCUTS = [
  "DOCUMENT",
  "INTEREST",
  "LATE FEES",
  "DL INTEREST",
  "GL INTEREST",
  "VL PROFIT",
  "GL DOCUMENT",
  "MONEY TRANSFER INCOME",
];

const EXPENSE_SHORTCUTS = [
  "RENT",
  "SALARY",
  "EB BILL",
  "FLOWER",
  "DEPOSIT INTEREST PAID",
  "3 LAKHS COVER AMOUNT",
  "CHEETU COVER AMOUNT",
  "RECHARGE AIR FYBER",
  "STATIONERY EXPENSES",
  "STAMP",
];

function AddMonthlyConfirmModal({ open, data, onConfirm, onCancel, busy }) {
  if (!open || !data) return null;
  const isIncome = data.kind === "income";

  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog save-confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap save">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Confirm Monthly Accounts Entry</h3>
            <p className="modal-subheading">{data.monthName} {data.year} ({data.ym})</p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-meta-grid">
            <div className="modal-meta-cell">
              <span className="mm-label">MONTH / YEAR</span>
              <span className="mm-value mono">{data.monthName} {data.year}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">TYPE</span>
              <span className={`mm-value ${isIncome ? "text-emerald" : "text-rose"}`}>
                {isIncome ? "↓ Income (வரவு)" : "↑ Expenses (செலவு)"}
              </span>
            </div>
            <div className="modal-meta-cell" style={{ gridColumn: "1 / -1" }}>
              <span className="mm-label">PARTICULARS (விபரம்)</span>
              <span className="mm-value" style={{ wordBreak: "break-word" }}>
                {data.particulars}
              </span>
            </div>
          </div>

          <div className="save-total-strip">
            <div>
              <div className="save-total-lbl">{isIncome ? "INCOME AMOUNT" : "EXPENSE AMOUNT"}</div>
              <div className="save-total-ta" lang="ta">{isIncome ? "வரவு தொகை" : "செலவு தொகை"}</div>
            </div>
            <div className="save-total-val mono">{inr(data.amount)}</div>
          </div>

          <div className="save-sheets-box">
            <span className="save-sheets-title">SHEET TO BE UPDATED:</span>
            <div className="save-sheets-list">
              <span className="save-sheet-pill">Monthly Accounts ({data.year} → {data.monthName})</span>
            </div>
          </div>
        </div>

        <div className="modal-footer-btns">
          <button type="button" className="btn-modal-cancel" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-modal-confirm-save" onClick={onConfirm} disabled={busy}>
            {busy ? (
              <>
                <span className="spinner-inline" />
                <span>Saving Entry…</span>
              </>
            ) : (
              <span>✓ Confirm &amp; Add</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditMonthlyModal({ item, monthName, year, onSave, onCancel, busy, error }) {
  const [particulars, setParticulars] = useState("");
  const [kind, setKind] = useState("income");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!item) return;
    setParticulars(item.particulars || "");
    if ((item.expenses || 0) > 0 && !(item.income > 0)) {
      setKind("expenses");
      setAmount(String(item.expenses || 0));
    } else {
      setKind("income");
      setAmount(String(item.income || 0));
    }
  }, [item]);

  if (!item) return null;

  const origIsIncome = (item.income || 0) > 0;
  const origVal = origIsIncome ? item.income : item.expenses || 0;
  const nextVal = Number(amount) || 0;
  const isIncome = kind === "income";

  const submit = (e) => {
    e.preventDefault();
    const cleanPart = particulars.trim().toUpperCase();
    if (!cleanPart || nextVal < 0) return;
    onSave({
      row: item.row || null,
      oldParticulars: item.particulars,
      particulars: cleanPart,
      income: isIncome ? nextVal : 0,
      expenses: !isIncome ? nextVal : 0,
    });
  };

  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog save-confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap save">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Edit Monthly Entry</h3>
            <p className="modal-subheading">
              {monthName} {year}{item.row ? ` • Sheet Row #${item.row}` : " • New Sheet Row"}
            </p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <form onSubmit={submit}>
          <div className="modal-body-content" style={{ display: "grid", gap: 14 }}>
            <div className="modal-meta-grid">
              <div className="modal-meta-cell">
                <span className="mm-label">ORIGINAL PARTICULARS</span>
                <span className="mm-value">{item.particulars}</span>
              </div>
              <div className="modal-meta-cell">
                <span className="mm-label">ORIGINAL {origIsIncome ? "INCOME" : "EXPENSES"}</span>
                <span className={`mm-value mono ${origIsIncome ? "text-emerald" : "text-rose"}`}>
                  {inr(origVal)}
                </span>
              </div>
            </div>

            <div>
              <label className="field-lbl">
                <span className="field-en">Particulars</span>
                <span className="field-ta" lang="ta">விபரம்</span>
              </label>
              <input
                type="text"
                className="input-primary"
                value={particulars}
                onChange={(e) => setParticulars(e.target.value)}
                required
                disabled={busy}
              />
            </div>

            <div>
              <label className="field-lbl">
                <span className="field-en">Entry Type</span>
              </label>
              <div className="seg-switch">
                <button
                  type="button"
                  className={`seg-btn green ${isIncome ? "active" : ""}`}
                  onClick={() => setKind("income")}
                  disabled={busy}
                >
                  ↓ Income (வரவு)
                </button>
                <button
                  type="button"
                  className={`seg-btn red ${!isIncome ? "active" : ""}`}
                  onClick={() => setKind("expenses")}
                  disabled={busy}
                >
                  ↑ Expenses (செலவு)
                </button>
              </div>
            </div>

            <div>
              <label className="field-lbl">
                <span className="field-en">Amount</span>
                <span className="field-ta" lang="ta">தொகை</span>
              </label>
              <div className="currency-input-wrap">
                <span className="currency-prefix">₹</span>
                <input
                  type="text"
                  className="input-currency"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder="0"
                  disabled={busy}
                />
              </div>
            </div>

            <div className="save-total-strip" style={{ marginTop: 2 }}>
              <div>
                <div className="save-total-lbl">UPDATED {isIncome ? "INCOME" : "EXPENSES"}</div>
                <div className="save-total-ta">{particulars.trim().toUpperCase() || "—"}</div>
              </div>
              <div className="save-total-val mono">{inr(nextVal)}</div>
            </div>

            <div className="save-sheets-box" style={{ marginTop: 0 }}>
              <span className="save-sheets-title">GOOGLE SHEET TO UPDATE</span>
              <div className="save-sheets-list">
                <span className="save-sheet-pill">Monthly Accounts ({year} • {monthName})</span>
              </div>
            </div>

            {error && (
              <div className="alert-banner alert-error">
                <span className="alert-icon">⚠</span>
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="modal-footer-btns">
            <button type="button" className="btn-modal-cancel" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn-modal-confirm-save" disabled={busy || !particulars.trim()}>
              {busy ? (
                <>
                  <span className="spinner-inline" />
                  <span>Updating Sheet…</span>
                </>
              ) : (
                <span>✓ Save Changes</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteMonthlyConfirmModal({ item, monthName, year, onConfirm, onCancel, busy, error }) {
  if (!item) return null;
  const val = item.income > 0 ? item.income : item.expenses || 0;
  const isIncome = item.income > 0;

  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog save-confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap" style={{ background: "#fff1f2", borderColor: "#fecdd3", color: "#e11d48" }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Delete Monthly Entry?</h3>
            <p className="modal-subheading">
              {monthName} {year}{item.row ? ` • Sheet Row #${item.row}` : ""}
            </p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-meta-grid">
            <div className="modal-meta-cell">
              <span className="mm-label">MONTH</span>
              <span className="mm-value mono">{monthName} {year}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">PARTICULARS</span>
              <span className="mm-value">{item.particulars}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">{isIncome ? "INCOME" : "EXPENSES"}</span>
              <span className={`mm-value mono ${isIncome ? "text-emerald" : "text-rose"}`}>{inr(val)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">SHEET ROW</span>
              <span className="mm-value mono">{item.row ? `#${item.row}` : "—"}</span>
            </div>
          </div>

          <div className="modal-alert-box">
            <span className="alert-box-icon">⚠</span>
            <span>
              This will remove <b>{item.particulars}</b> from the <b>Monthly Accounts {year}</b> Google Sheet and recalculate the month&apos;s totals.
            </span>
          </div>

          {error && (
            <div className="alert-banner alert-error" style={{ marginTop: 12 }}>
              <span className="alert-icon">⚠</span>
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="modal-footer-btns">
          <button type="button" className="btn-modal-cancel" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-modal-confirm-delete" onClick={onConfirm} disabled={busy}>
            {busy ? (
              <>
                <span className="spinner-inline" />
                <span>Deleting…</span>
              </>
            ) : (
              <span>Delete Entry</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Monthly() {
  const [ym, setYm] = useState(currentYm);
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("income");
  const [part, setPart] = useState("");
  const [amt, setAmt] = useState("");
  const [docHp, setDocHp] = useState("");
  const [docDate, setDocDate] = useState(() => {
    const dt = new Date();
    return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  });
  const [busy, setBusy] = useState(false);
  const [formMsg, setFormMsg] = useState({ t: "", ok: false });
  const [confirmAddOpen, setConfirmAddOpen] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [deleteItem, setDeleteItem] = useState(null);
  const [rowBusy, setRowBusy] = useState(false);
  const [rowModalErr, setRowModalErr] = useState("");
  const [tableMsg, setTableMsg] = useState({ t: "", ok: false });

  const prevMonth = () => {
    const base = /^\d{4}-\d{2}$/.test(ym) ? ym : currentYm();
    const [y, m] = base.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 2, 1));
    setYm(dt.toISOString().slice(0, 7));
  };

  const nextMonth = () => {
    const base = /^\d{4}-\d{2}$/.test(ym) ? ym : currentYm();
    const [y, m] = base.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m, 1));
    setYm(dt.toISOString().slice(0, 7));
  };

  const loadMonth = async (targetYm = ym) => {
    try {
      const res = await getMonthly(targetYm);
      setD(res);
      setErr("");
    } catch (e) {
      setD(null);
      setErr(e.message);
    }
  };

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    let cancelled = false;
    setErr("");
    setFormMsg({ t: "", ok: false });
    setLoading(true);
    getMonthly(ym)
      .then((res) => {
        if (cancelled) return;
        setD(res);
        setLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setD(null);
        setErr(e.message);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ym]);

  const monthName = d?.month || ym;
  const year = d?.year || ym.slice(0, 4);

  const s = d?.summary || {};
  const hpInterest = s.hpInterest || 0;
  const dlInterest = s.dlInterest || 0;
  const glInterest = s.glInterest || 0;
  const vlInterest = s.vlInterest || 0;
  const lateFees = s.lateFees || 0;
  const otherIncome = s.otherIncome || 0;
  const documentIncome = s.documentIncome || 0;
  const totalIncome = s.totalIncome || 0;
  const expenses = s.expenses || 0;
  const profit = s.profit ?? totalIncome - expenses;

  const otherParts = [];
  if (lateFees > 0) otherParts.push(`Late Fees ${inr(lateFees)}`);
  if (glInterest > 0) otherParts.push(`GL ${inr(glInterest)}`);
  if (vlInterest > 0) otherParts.push(`VL ${inr(vlInterest)}`);
  if ((s.miscIncome || 0) > 0) otherParts.push(`Other ${inr(s.miscIncome)}`);

  const isDocEntry = kind === "income" && /\b(DOCUMENT|HP\s*DOC|DOC\s*CHARGES?)\b/i.test(part.trim());

  const addEntry = (e) => {
    e.preventDefault();
    if (!part.trim() || !(Number(amt) > 0)) {
      return setFormMsg({ t: "Enter the particulars description and a valid amount", ok: false });
    }
    setFormMsg({ t: "", ok: false });
    setConfirmAddOpen(true);
  };

  const confirmAdd = async () => {
    setBusy(true);
    setFormMsg({ t: "", ok: false });
    try {
      const payload = {
        ym,
        particulars: part.trim().toUpperCase(),
        [kind]: Number(amt),
      };
      if (isDocEntry) {
        if (docHp.trim()) payload.docHp = docHp.trim().toUpperCase();
        if (docDate) payload.docDate = docDate;
      }
      const res = await addMonthlyEntry(payload);
      setConfirmAddOpen(false);
      setPart("");
      setAmt("");
      setDocHp("");
      const docNote = res.docFeeRow ? ` & Document Fees (row ${res.docFeeRow})` : "";
      const warnNote = res.docFeeWarning ? ` (Doc Fees note: ${res.docFeeWarning})` : "";
      setFormMsg({
        t: `${res.action === "added" ? "Added" : "Updated"} entry in ${res.month} ${res.year} (row ${res.row})${docNote}!${warnNote}`,
        ok: true,
      });
      await loadMonth(ym);
    } catch (er) {
      setConfirmAddOpen(false);
      setFormMsg({ t: er.message || "Could not save Monthly Accounts entry", ok: false });
    }
    setBusy(false);
  };

  const handleSaveEdit = async (payload) => {
    setRowBusy(true);
    setRowModalErr("");
    try {
      const res = await updateMonthlyEntry({ ym, ...payload });
      setEditItem(null);
      setTableMsg({
        t: `Updated "${res.particulars}" in ${res.month} ${res.year} (row ${res.row})!`,
        ok: true,
      });
      await loadMonth(ym);
    } catch (er) {
      setRowModalErr(er.message || "Could not update entry");
    }
    setRowBusy(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteItem) return;
    setRowBusy(true);
    setRowModalErr("");
    try {
      const res = await deleteMonthlyEntry({
        ym,
        row: deleteItem.row || null,
        particulars: deleteItem.particulars,
      });
      setDeleteItem(null);
      setTableMsg({
        t: `Deleted "${res.particulars}" from ${res.month} ${res.year} (row ${res.row})!`,
        ok: true,
      });
      await loadMonth(ym);
    } catch (er) {
      setRowModalErr(er.message || "Could not delete entry");
    }
    setRowBusy(false);
  };

  const shortcuts = kind === "income" ? INCOME_SHORTCUTS : EXPENSE_SHORTCUTS;

  return (
    <div className="page-wrapper">
      <EditMonthlyModal
        item={editItem}
        monthName={monthName}
        year={year}
        onSave={handleSaveEdit}
        onCancel={() => !rowBusy && setEditItem(null)}
        busy={rowBusy}
        error={rowModalErr}
      />

      <DeleteMonthlyConfirmModal
        item={deleteItem}
        monthName={monthName}
        year={year}
        onConfirm={handleConfirmDelete}
        onCancel={() => !rowBusy && setDeleteItem(null)}
        busy={rowBusy}
        error={rowModalErr}
      />

      <AddMonthlyConfirmModal
        open={confirmAddOpen}
        data={{
          ym,
          monthName,
          year,
          kind,
          particulars: part.trim().toUpperCase(),
          amount: Number(amt) || 0,
        }}
        onConfirm={confirmAdd}
        onCancel={() => !busy && setConfirmAddOpen(false)}
        busy={busy}
      />

      {/* Session Header */}
      <section className="session-bar">
        <div className="session-left">
          <div className="session-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          </div>
          <div>
            <div className="session-title">Monthly Accounts &amp; Profit Report</div>
            <div className="session-desc">
              HP Interest, DL Interest, Other Income (Late Fees, GL &amp; VL), Document Income, Expenses &amp; Net Profit
            </div>
          </div>
        </div>

        <div className="session-stat-card">
          <div className="session-stat-label">{monthName} PROFIT</div>
          <div className={`session-stat-val mono ${profit >= 0 ? "text-emerald-bright" : "text-rose-bright"}`}>
            {inr(profit)}
          </div>
        </div>
      </section>

      {/* Month Navigator Card */}
      <div className="daily-filter-card card glass-card">
        <div className="month-nav-row">
          <button
            type="button"
            className="btn-nav-month"
            onClick={prevMonth}
            title="Previous month"
          >
            ← Previous Month
          </button>

          <div className="month-picker-wrap">
            <label className="filter-label">Select Month / மாதம்:</label>
            <input
              type="month"
              value={ym}
              onChange={(e) => setYm(e.target.value)}
              className="input-month-picker"
            />
          </div>

          <button
            type="button"
            className="btn-nav-month"
            onClick={nextMonth}
            title="Next month"
          >
            Next Month →
          </button>
        </div>

        {err && (
          <div className="alert-banner alert-error" style={{ marginTop: 14 }}>
            <span className="alert-icon">⚠</span>
            <span>{err}</span>
          </div>
        )}

        {!err && d && !d.summary && (
          <div className="alert-banner alert-error" style={{ marginTop: 14 }}>
            <span className="alert-icon">⚠</span>
            <span>
              Backend API returned an outdated Monthly format. Make sure your local backend is running or push &amp; redeploy the latest backend to Render.
            </span>
          </div>
        )}

        {!err && d && d.summary && !s.exists && (
          <div className="empty-day-banner" style={{ marginTop: 14 }}>
            <span className="empty-icon">📅</span>
            <div>
              <b>No "{monthName}" block found in the {year} tab of Monthly Accounts.</b>
              <p>Select another month or add the {monthName} block in your Monthly Accounts sheet.</p>
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="loading-state-card">
          <div className="spinner-large" />
          <p>Loading Monthly Accounts for {ym}…</p>
        </div>
      )}

      {/* 6 Header KPI Cards */}
      {!loading && d && d.summary && (
        <div className="monthly-kpi-grid">
          <div className="kpi-metric-card border-blue">
            <div className="metric-header">
              <span className="metric-icon">🚗</span>
              <span className="metric-tag">HP VATTI</span>
            </div>
            <div className="metric-label">HP INTEREST (HP வட்டி)</div>
            <div className="metric-val mono text-blue">{inr(hpInterest)}</div>
            <div className="metric-sub">Hire Purchase interest</div>
          </div>

          <div className="kpi-metric-card border-violet">
            <div className="metric-header">
              <span className="metric-icon">💳</span>
              <span className="metric-tag">DL VATTI</span>
            </div>
            <div className="metric-label">DL INTEREST (DL வட்டி)</div>
            <div className="metric-val mono text-violet">{inr(dlInterest)}</div>
            <div className="metric-sub">Daily Loan interest</div>
          </div>

          <div className="kpi-metric-card border-amber">
            <div className="metric-header">
              <span className="metric-icon">✨</span>
              <span className="metric-tag">LATE FEES · GL · VL</span>
            </div>
            <div className="metric-label">OTHER INCOME (மற்ற வரவு)</div>
            <div className="metric-val mono text-amber">{inr(otherIncome)}</div>
            <div className="metric-sub">
              {otherParts.length > 0 ? otherParts.join(" + ") : "Late Fees, GL & VL interest"}
            </div>
          </div>

          <div className="kpi-metric-card border-blue">
            <div className="metric-header">
              <span className="metric-icon">📄</span>
              <span className="metric-tag">DOCUMENT</span>
            </div>
            <div className="metric-label">DOCUMENT INCOME</div>
            <div className="metric-val mono text-blue">{inr(documentIncome)}</div>
            <div className="metric-sub">Document charges income</div>
          </div>

          <div className="kpi-metric-card border-rose">
            <div className="metric-header">
              <span className="metric-icon">🧾</span>
              <span className="metric-tag">COMPANY EXPENSES</span>
            </div>
            <div className="metric-label">EXPENSES (செலவுகள்)</div>
            <div className="metric-val mono text-rose">{inr(expenses)}</div>
            <div className="metric-sub">Rent, salary, flower, taxes &amp; expenses</div>
          </div>

          <div className={`kpi-metric-card monthly-profit-card ${profit >= 0 ? "border-emerald" : "border-rose"}`}>
            <div className="metric-header">
              <span className="metric-icon">🏆</span>
              <span className="metric-tag">NET PROFIT</span>
            </div>
            <div className="metric-label">PROFIT (லாபம்)</div>
            <div className={`metric-val mono ${profit >= 0 ? "text-emerald" : "text-rose"}`}>
              {inr(profit)}
            </div>
            <div className="metric-sub">
              Income ({inr(totalIncome)}) − Expenses ({inr(expenses)})
            </div>
          </div>
        </div>
      )}

      {/* Selected Month Accounts Ledger */}
      {!loading && d && s.items?.length > 0 && (
        <div className="card glass-card ledger-card">
          <div className="card-header flex-between">
            <div>
              <h2 className="card-title">{s.title || `${monthName} ${year}`} — Monthly Accounts Details</h2>
              <p className="card-subtitle">All income &amp; expense entries from the Monthly Accounts {year} tab</p>
            </div>
            <button
              type="button"
              className="btn-print-mini"
              onClick={() => window.print()}
            >
              🖨 Print Summary
            </button>
          </div>

          {tableMsg.t && (
            <div className={`alert-banner ${tableMsg.ok ? "alert-success" : "alert-error"}`} style={{ marginBottom: 14 }}>
              <span className="alert-icon">{tableMsg.ok ? "✓" : "⚠"}</span>
              <span>{tableMsg.t}</span>
            </div>
          )}

          <div className="modern-table-wrapper">
            <table className="modern-table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>S.No</th>
                  <th>Particulars / விபரம்</th>
                  <th style={{ textAlign: "right" }}>Income (வரவு)</th>
                  <th style={{ textAlign: "right" }}>Expenses (செலவு)</th>
                  <th style={{ width: 110, textAlign: "center" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {s.items.map((item, idx) => (
                  <tr key={item.row || `${item.particulars}-${idx}`} className="data-row">
                    <td><span className="sno-tag">#{idx + 1}</span></td>
                    <td className="font-semibold">{item.particulars}</td>
                    <td style={{ textAlign: "right" }} className="mono font-semibold text-emerald">
                      {item.income ? inr(item.income) : "—"}
                    </td>
                    <td style={{ textAlign: "right" }} className="mono font-semibold text-rose">
                      {item.expenses ? inr(item.expenses) : "—"}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <button
                          type="button"
                          className="btn-edit-receipt"
                          title={`Edit ${item.particulars}`}
                          onClick={() => {
                            setRowModalErr("");
                            setTableMsg({ t: "", ok: false });
                            setEditItem(item);
                          }}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="btn-delete-receipt"
                          title={`Delete ${item.particulars}`}
                          disabled={!item.row}
                          onClick={() => {
                            setRowModalErr("");
                            setTableMsg({ t: "", ok: false });
                            setDeleteItem(item);
                          }}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                <tr className="totals-footer-row">
                  <td></td>
                  <td><b>TOTAL INCOME &amp; EXPENSES ({monthName})</b></td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-emerald">
                    {inr(totalIncome)}
                  </td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-rose">
                    {inr(expenses)}
                  </td>
                  <td></td>
                </tr>
                <tr className="totals-footer-row">
                  <td></td>
                  <td><b>PROFIT (Total Income − Expenses)</b></td>
                  <td colSpan={3} style={{ textAlign: "right", fontSize: "16px" }} className={`mono font-extrabold ${profit >= 0 ? "text-emerald" : "text-rose"}`}>
                    {inr(profit)}
                  </td>
                </tr>
                {s.coverKaasu > 0 && (
                  <tr className="data-row">
                    <td></td>
                    <td className="font-semibold">COVER KAASU MANICKAM</td>
                    <td colSpan={3} style={{ textAlign: "right" }} className="mono font-semibold text-rose">
                      − {inr(s.coverKaasu)}
                    </td>
                  </tr>
                )}
                {s.finalProfit !== null && s.finalProfit !== undefined && (
                  <tr className="totals-footer-row">
                    <td></td>
                    <td><b>FINAL PROFIT</b></td>
                    <td colSpan={3} style={{ textAlign: "right", fontSize: "16px" }} className="mono font-extrabold text-amber">
                      {inr(s.finalProfit)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Year Month-wise Summary Table */}
      {!loading && d && d.yearlyMonths?.length > 0 && (
        <div className="card glass-card ledger-card">
          <div className="card-header flex-between">
            <div>
              <h2 className="card-title">{year} — Month-wise Accounts Summary</h2>
              <p className="card-subtitle">Click any month row to inspect its details</p>
            </div>
          </div>

          <div className="modern-table-wrapper">
            <table className="modern-table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th style={{ textAlign: "right" }}>HP Interest</th>
                  <th style={{ textAlign: "right" }}>DL Interest</th>
                  <th style={{ textAlign: "right" }}>Other Income</th>
                  <th style={{ textAlign: "right" }}>Document</th>
                  <th style={{ textAlign: "right" }}>Expenses</th>
                  <th style={{ textAlign: "right" }}>Profit</th>
                </tr>
              </thead>
              <tbody>
                {d.yearlyMonths.map((mRow) => {
                  const targetYm = `${year}-${String(mRow.monthIdx + 1).padStart(2, "0")}`;
                  const isCurrent = targetYm === ym;
                  return (
                    <tr
                      key={mRow.monthIdx}
                      className={`data-row ${isCurrent ? "dl-selected-row" : ""}`}
                      style={{ cursor: "pointer" }}
                      onClick={() => setYm(targetYm)}
                      title={`View ${mRow.month} ${year}`}
                    >
                      <td className="font-bold">
                        {mRow.month}
                        {isCurrent && <span className="hp-pill" style={{ marginLeft: 8 }}>Selected</span>}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono text-blue font-semibold">
                        {inr(mRow.hpInterest)}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono text-violet font-semibold">
                        {inr(mRow.dlInterest)}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono text-amber font-semibold">
                        {inr(mRow.otherIncome)}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono text-blue font-semibold">
                        {inr(mRow.documentIncome)}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono text-rose font-semibold">
                        {inr(mRow.expenses)}
                      </td>
                      <td style={{ textAlign: "right" }} className={`mono font-bold ${mRow.profit >= 0 ? "text-emerald" : "text-rose"}`}>
                        {inr(mRow.profit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Entry Form for Monthly Accounts */}
      <form className="card glass-card manual-entry-card" onSubmit={addEntry}>
        <div className="card-header">
          <div className="card-title-wrap">
            <span className="card-icon-tag">+</span>
            <div>
              <h2 className="card-title">Add Manual Entry to Monthly Accounts ({monthName} {year})</h2>
              <p className="card-subtitle">
                Record monthly income (Document, Interest, Late Fees, DL/GL/VL) or company expenses (Rent, Salary, EB, etc.)
              </p>
            </div>
          </div>
        </div>

        <div className="manual-form-grid">
          <div className="type-toggle-section">
            <label className="field-lbl">
              <span className="field-en">Entry Type</span>
            </label>
            <div className="seg-switch">
              <button
                type="button"
                className={`seg-btn green ${kind === "income" ? "active" : ""}`}
                onClick={() => setKind("income")}
              >
                ↓ Income (வரவு)
              </button>
              <button
                type="button"
                className={`seg-btn red ${kind === "expenses" ? "active" : ""}`}
                onClick={() => setKind("expenses")}
              >
                ↑ Expenses (செலவு)
              </button>
            </div>
          </div>

          <div className="amount-input-section">
            <label className="field-lbl">
              <span className="field-en">Amount</span>
              <span className="field-ta" lang="ta">தொகை</span>
            </label>
            <div className="currency-input-wrap">
              <span className="currency-prefix">₹</span>
              <input
                type="text"
                value={amt}
                inputMode="decimal"
                onChange={(e) => {
                  setAmt(e.target.value.replace(/[^0-9.]/g, ""));
                  if (formMsg.t) setFormMsg({ t: "", ok: false });
                }}
                placeholder="0"
                className="input-currency"
              />
            </div>
          </div>

          <div className="particulars-input-section full-col">
            <label className="field-lbl">
              <span className="field-en">Particulars (Description)</span>
              <span className="field-ta" lang="ta">விபரம்</span>
            </label>
            <input
              type="text"
              value={part}
              onChange={(e) => {
                setPart(e.target.value);
                if (formMsg.t) setFormMsg({ t: "", ok: false });
              }}
              placeholder={kind === "income" ? "e.g. DOCUMENT, GL INTEREST, VL PROFIT" : "e.g. RENT, SALARY, EB BILL"}
              className="input-primary"
            />
            <div className="quick-tags-strip">
              <span className="quick-tag-label">
                {kind === "income" ? "Income shortcuts:" : "Expense shortcuts:"}
              </span>
              {shortcuts.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="suggestion-chip"
                  onClick={() => {
                    setPart(suggestion);
                    if (formMsg.t) setFormMsg({ t: "", ok: false });
                  }}
                >
                  {suggestion}
                </button>
              ))}
            </div>
            {isDocEntry && (
              <div className="manual-form-grid" style={{ marginTop: 12 }}>
                <div>
                  <label className="field-lbl">
                    <span className="field-en">HP No (for Document Fees Sheet, optional)</span>
                  </label>
                  <input
                    type="text"
                    value={docHp}
                    onChange={(e) => setDocHp(e.target.value)}
                    placeholder="e.g. 592 or -"
                    className="input-primary"
                  />
                </div>
                <div>
                  <label className="field-lbl">
                    <span className="field-en">Document Date (optional)</span>
                  </label>
                  <input
                    type="date"
                    value={docDate}
                    onChange={(e) => setDocDate(e.target.value)}
                    className="input-primary"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {formMsg.t && (
          <div className={`alert-banner ${formMsg.ok ? "alert-success" : "alert-error"}`} style={{ marginTop: 14 }}>
            <span className="alert-icon">{formMsg.ok ? "✓" : "⚠"}</span>
            <span>{formMsg.t}</span>
          </div>
        )}

        <div className="manual-form-actions">
          <button
            type="submit"
            className="btn-primary-action"
            disabled={busy}
          >
            {busy ? "Writing to Monthly Sheet…" : "✓ Add to Monthly Accounts"}
          </button>
        </div>
      </form>
    </div>
  );
}
