import { useEffect, useState } from "react";
import { getMonthly, addMonthlyEntry } from "../services/api.js";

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

export default function Monthly() {
  const [ym, setYm] = useState(currentYm);
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("income");
  const [part, setPart] = useState("");
  const [amt, setAmt] = useState("");
  const [busy, setBusy] = useState(false);
  const [formMsg, setFormMsg] = useState({ t: "", ok: false });
  const [confirmAddOpen, setConfirmAddOpen] = useState(false);

  const prevMonth = () => {
    const [y, m] = ym.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 2, 1));
    setYm(dt.toISOString().slice(0, 7));
  };

  const nextMonth = () => {
    const [y, m] = ym.split("-").map(Number);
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
      const res = await addMonthlyEntry({
        ym,
        particulars: part.trim().toUpperCase(),
        [kind]: Number(amt),
      });
      setConfirmAddOpen(false);
      setPart("");
      setAmt("");
      setFormMsg({
        t: `${res.action === "added" ? "Added" : "Updated"} entry in ${res.month} ${res.year} (row ${res.row})!`,
        ok: true,
      });
      await loadMonth(ym);
    } catch (er) {
      setConfirmAddOpen(false);
      setFormMsg({ t: er.message || "Could not save Monthly Accounts entry", ok: false });
    }
    setBusy(false);
  };

  const shortcuts = kind === "income" ? INCOME_SHORTCUTS : EXPENSE_SHORTCUTS;

  return (
    <div className="page-wrapper">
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
      {!loading && d && (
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

          <div className="modern-table-wrapper">
            <table className="modern-table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>S.No</th>
                  <th>Particulars / விபரம்</th>
                  <th style={{ textAlign: "right" }}>Income (வரவு)</th>
                  <th style={{ textAlign: "right" }}>Expenses (செலவு)</th>
                </tr>
              </thead>
              <tbody>
                {s.items.map((item, idx) => (
                  <tr key={idx} className="data-row">
                    <td><span className="sno-tag">#{idx + 1}</span></td>
                    <td className="font-semibold">{item.particulars}</td>
                    <td style={{ textAlign: "right" }} className="mono font-semibold text-emerald">
                      {item.income ? inr(item.income) : "—"}
                    </td>
                    <td style={{ textAlign: "right" }} className="mono font-semibold text-rose">
                      {item.expenses ? inr(item.expenses) : "—"}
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
                </tr>
                <tr className="totals-footer-row">
                  <td></td>
                  <td><b>PROFIT (Total Income − Expenses)</b></td>
                  <td colSpan={2} style={{ textAlign: "right", fontSize: "16px" }} className={`mono font-extrabold ${profit >= 0 ? "text-emerald" : "text-rose"}`}>
                    {inr(profit)}
                  </td>
                </tr>
                {s.coverKaasu > 0 && (
                  <tr className="data-row">
                    <td></td>
                    <td className="font-semibold">COVER KAASU MANICKAM</td>
                    <td colSpan={2} style={{ textAlign: "right" }} className="mono font-semibold text-rose">
                      − {inr(s.coverKaasu)}
                    </td>
                  </tr>
                )}
                {s.finalProfit !== null && s.finalProfit !== undefined && (
                  <tr className="totals-footer-row">
                    <td></td>
                    <td><b>FINAL PROFIT</b></td>
                    <td colSpan={2} style={{ textAlign: "right", fontSize: "16px" }} className="mono font-extrabold text-amber">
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
