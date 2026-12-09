import { useEffect, useState } from "react";
import { getMonthly } from "../services/api.js";

const inr = (v) => "₹ " + (Number(v) || 0).toLocaleString("en-IN");
const currentYm = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 7);
};

export default function Monthly() {
  const [ym, setYm] = useState(currentYm);
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const prevMonth = () => {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 2, 1));
    setYm(d.toISOString().slice(0, 7));
  };

  const nextMonth = () => {
    const [y, m] = ym.split("-").map(Number);
    const d = new Date(Date.UTC(y, m, 1));
    setYm(d.toISOString().slice(0, 7));
  };

  useEffect(() => {
    let cancelled = false;
    setErr("");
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
  const grandTotal = d?.totals?.total || 0;
  const asalTotal = d?.totals?.asal || 0;
  const vattiTotal = d?.totals?.vatti || 0;
  const asalPct = grandTotal > 0 ? Math.round((asalTotal / grandTotal) * 100) : 0;
  const vattiPct = grandTotal > 0 ? 100 - asalPct : 0;

  return (
    <div className="page-wrapper">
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
            <div className="session-title">Monthly Collection Report</div>
            <div className="session-desc">Daily breakdown of Asal (Principal) & Vatti (Interest)</div>
          </div>
        </div>

        <div className="session-stat-card">
          <div className="session-stat-label">{monthName} GRAND TOTAL</div>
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
      </div>

      {loading && (
        <div className="loading-state-card">
          <div className="spinner-large" />
          <p>Loading monthly sheet data for {ym}…</p>
        </div>
      )}

      {/* 3 Metric Cards for Asal, Vatti, and Total */}
      {!loading && d && (
        <div className="daily-kpi-grid">
          <div className="kpi-metric-card border-blue">
            <div className="metric-header">
              <span className="metric-icon">💎</span>
              <span className="metric-tag">{asalPct}% OF TOTAL</span>
            </div>
            <div className="metric-label">TOTAL ASAL (அசல்)</div>
            <div className="metric-val mono text-blue">{inr(asalTotal)}</div>
            <div className="metric-sub">Principal loan collections</div>
          </div>

          <div className="kpi-metric-card border-emerald">
            <div className="metric-header">
              <span className="metric-icon">📈</span>
              <span className="metric-tag">{vattiPct}% OF TOTAL</span>
            </div>
            <div className="metric-label">TOTAL VATTI (வட்டி)</div>
            <div className="metric-val mono text-emerald">{inr(vattiTotal)}</div>
            <div className="metric-sub">Interest revenue earned</div>
          </div>

          <div className="kpi-metric-card border-amber">
            <div className="metric-header">
              <span className="metric-icon">🏆</span>
              <span className="metric-tag">{d.rows.length} DAYS RECORDED</span>
            </div>
            <div className="metric-label">GRAND TOTAL (அசல் + வட்டி)</div>
            <div className="metric-val mono text-amber">{inr(grandTotal)}</div>
            <div className="metric-sub">Net collection for {monthName}</div>
          </div>
        </div>
      )}

      {/* Monthly Table */}
      {!loading && d && (
        <div className="card glass-card ledger-card">
          <div className="card-header flex-between">
            <div>
              <h2 className="card-title">{monthName} Daily Collection Ledger</h2>
              <p className="card-subtitle">Showing all active collection dates for {ym}</p>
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
                  <th>Date (தேதி)</th>
                  <th style={{ textAlign: "right" }}>Asal / அசல்</th>
                  <th style={{ textAlign: "right" }}>Vatti / வட்டி</th>
                  <th style={{ textAlign: "right" }}>Day Total / மொத்தம்</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: "30px 0", color: "var(--text-muted)" }}>
                      No collection entries recorded for this month.
                    </td>
                  </tr>
                ) : (
                  d.rows.map((r, i) => (
                    <tr key={i} className="data-row">
                      <td><span className="sno-tag">#{r.sno || i + 1}</span></td>
                      <td className="mono font-semibold">{r.date}</td>
                      <td style={{ textAlign: "right" }} className="mono text-blue font-semibold">
                        {inr(r.asal)}
                      </td>
                      <td style={{ textAlign: "right" }} className="mono text-emerald font-semibold">
                        {inr(r.vatti)}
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
                  <td>
                    <b>TOTAL ({monthName})</b>
                  </td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-blue">
                    {inr(asalTotal)}
                  </td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-emerald">
                    {inr(vattiTotal)}
                  </td>
                  <td style={{ textAlign: "right", fontSize: "16px" }} className="mono font-extrabold text-amber">
                    {inr(grandTotal)}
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
