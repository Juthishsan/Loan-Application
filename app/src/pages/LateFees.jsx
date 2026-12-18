import { useEffect, useState } from "react";
import { getLateFees } from "../services/api.js";

const inr = (v) => "₹ " + (Number(v) || 0).toLocaleString("en-IN");
const currentYm = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 7);
};

export default function LateFees() {
  const [ym, setYm] = useState(currentYm);
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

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

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    let cancelled = false;
    setErr("");
    setLoading(true);
    getLateFees(ym)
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
  const grandTotal = d?.totals?.amount || 0;
  const totalBills = d?.totals?.count || 0;
  const avgDays = d?.totals?.avgDays || 0;

  const filteredRows = (d?.rows || []).filter((r) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      String(r.hp || "").toLowerCase().includes(q) ||
      String(r.bill || "").toLowerCase().includes(q) ||
      String(r.date || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="page-wrapper">
      {/* Session Header */}
      <section className="session-bar">
        <div className="session-left">
          <div className="session-icon late-fee-icon-badge">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
          <div>
            <div className="session-title">Late Fees (C.C.) Records</div>
            <div className="session-desc">Carrying charges & penalty records per month · Late fees workbook sync</div>
          </div>
        </div>

        <div className="session-stat-card">
          <div className="session-stat-label">{monthName} C.C. TOTAL</div>
          <div className="session-stat-val mono text-amber">{inr(grandTotal)}</div>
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

        {d && !d.exists && (
          <div className="empty-day-banner" style={{ marginTop: 14 }}>
            <span className="empty-icon">📅</span>
            <div>
              <b>{d.noTab ? `Tab for year ${d.tabName} not found in the late fees workbook.` : `No "${d.month}" block found in this year's late fees sheet.`}</b>
              <p>Late fee records are created automatically when payments with C.C. penalty are recorded.</p>
            </div>
          </div>
        )}
      </div>

      {loading && (
        <div className="loading-state-card">
          <div className="spinner-large" />
          <p>Loading late fees sheet data for {ym}…</p>
        </div>
      )}

      {/* 3 Metric Cards for C.C. Amount, Total Bills, and Avg Delay */}
      {!loading && d && d.exists && (
        <div className="daily-kpi-grid">
          <div className="kpi-metric-card border-amber">
            <div className="metric-header">
              <span className="metric-icon">⚡</span>
              <span className="metric-tag">TOTAL C.C.</span>
            </div>
            <div className="metric-label">TOTAL C.C. AMOUNT (அபராத தொகை)</div>
            <div className="metric-val mono text-amber">{inr(grandTotal)}</div>
            <div className="metric-sub">Late fee penalty collected in {monthName}</div>
          </div>

          <div className="kpi-metric-card border-blue">
            <div className="metric-header">
              <span className="metric-icon">📄</span>
              <span className="metric-tag">{totalBills} TOTAL</span>
            </div>
            <div className="metric-label">PENALIZED RECEIPTS (ரசீதுகள்)</div>
            <div className="metric-val mono text-blue">{totalBills} Bills</div>
            <div className="metric-sub">Installments paid after 5-day grace period</div>
          </div>

          <div className="kpi-metric-card border-rose">
            <div className="metric-header">
              <span className="metric-icon">⏱</span>
              <span className="metric-tag">DELAY AVERAGE</span>
            </div>
            <div className="metric-label">AVERAGE DELAY (சராசரி தாமதம்)</div>
            <div className="metric-val mono text-rose">{avgDays} Days</div>
            <div className="metric-sub">Average delay beyond scheduled due date</div>
          </div>
        </div>
      )}

      {/* Late Fees Ledger Table */}
      {!loading && d && d.exists && (
        <div className="card glass-card ledger-card">
          <div className="card-header flex-between">
            <div>
              <h2 className="card-title">{monthName} Late Fees (C.C.) Ledger</h2>
              <p className="card-subtitle">
                Showing all penalized installments recorded in late fees sheet for {ym}
              </p>
            </div>
            <div className="table-header-actions">
              <div className="table-search-input-wrap">
                <input
                  type="text"
                  placeholder="Filter by HP or Receipt..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="table-filter-input"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="clear-search-btn"
                    onClick={() => setSearchQuery("")}
                  >
                    ✕
                  </button>
                )}
              </div>
              <button
                type="button"
                className="btn-print-mini"
                onClick={() => window.print()}
              >
                🖨 Print C.C. Report
              </button>
            </div>
          </div>

          <div className="modern-table-wrapper">
            <table className="modern-table">
              <thead>
                <tr>
                  <th style={{ width: 55 }}>S.No</th>
                  <th>HP Number</th>
                  <th>Payment Date (தேதி)</th>
                  <th>Bill / Receipt No</th>
                  <th style={{ textAlign: "center" }}>No. of Days</th>
                  <th style={{ textAlign: "right" }}>Amount (C.C.)</th>
                  <th style={{ textAlign: "right" }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "34px 0", color: "var(--text-muted)" }}>
                      {searchQuery
                        ? `No late fee records match "${searchQuery}".`
                        : `No late fee records found for ${monthName}. All installments were paid on time or within the grace period.`}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map((r, i) => (
                    <tr key={`${r.hp || ""}-${r.bill || ""}-${r.date || ""}-${i}`} className="data-row">
                      <td><span className="sno-tag">#{r.sno || i + 1}</span></td>
                      <td>
                        <span className="hp-pill">HP #{r.hp}</span>
                      </td>
                      <td className="mono">{r.date}</td>
                      <td>
                        <b className="rno-badge">#{r.bill}</b>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <span className="late-days-tag">
                          {r.days} days
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }} className="mono font-semibold text-amber">
                        {inr(r.amount)}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono font-bold">
                        {inr(r.total)}
                      </td>
                    </tr>
                  ))
                )}

                {/* Footer Totals */}
                <tr className="totals-footer-row">
                  <td></td>
                  <td colSpan={3}>
                    <b>TOTAL ({filteredRows.length} {filteredRows.length === 1 ? "Bill" : "Bills"})</b>
                  </td>
                  <td style={{ textAlign: "center" }} className="mono font-bold">
                    Avg: {avgDays} days
                  </td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-amber">
                    {inr(filteredRows.reduce((s, x) => s + (Number(x.amount) || 0), 0))}
                  </td>
                  <td style={{ textAlign: "right", fontSize: "16px" }} className="mono font-extrabold text-amber">
                    {inr(filteredRows.reduce((s, x) => s + (Number(x.total) || 0), 0))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
