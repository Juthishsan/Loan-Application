import { useEffect, useState } from "react";
import { getDaily, addDaily, setBag } from "../services/api.js";

const inr = (v) => "₹ " + (Number(v) || 0).toLocaleString("en-IN");
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const QUICK_PARTICULARS = [
  "DL LOAN",
  "CHEETU",
  "SHOP RENT",
  "STAFF SALARY",
  "TEA & EXPENSES",
  "CURRENT BILL",
  "DIESEL / PETROL",
];

export default function Daily() {
  const [date, setDate] = useState(today());
  const [d, setD] = useState(null);
  const [kind, setKind] = useState("paid");
  const [part, setPart] = useState("");
  const [amt, setAmt] = useState("");
  const [bag, setBagAmt] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ t: "", ok: false });

  const load = async (targetDate = date) => {
    try {
      const x = await getDaily(targetDate);
      setD(x);
      setBagAmt(x.exists && x.bag ? String(x.bag) : "");
    } catch (e) {
      setD(null);
      setMsg({ t: e.message, ok: false });
    }
  };

  useEffect(() => {
    let cancelled = false;
    setMsg({ t: "", ok: false });
    getDaily(date)
      .then((x) => {
        if (cancelled) return;
        setD(x);
        setBagAmt(x.exists && x.bag ? String(x.bag) : "");
      })
      .catch((e) => {
        if (cancelled) return;
        setD(null);
        setMsg({ t: e.message, ok: false });
      });
    return () => {
      cancelled = true;
    };
  }, [date]);

  const add = async (e) => {
    e.preventDefault();
    if (!part.trim() || !Number(amt)) return setMsg({ t: "Enter the particulars description and valid amount", ok: false });
    setBusy(true);
    setMsg({ t: "", ok: false });
    try {
      const r = await addDaily({ date, particulars: part, [kind]: Number(amt) });
      setPart("");
      setAmt("");
      setMsg({ t: `Entry recorded in ${r.tab}, row ${r.row}!`, ok: true });
      await load();
    } catch (er) {
      setMsg({ t: er.message, ok: false });
    }
    setBusy(false);
  };

  const saveBag = async () => {
    setBusy(true);
    setMsg({ t: "", ok: false });
    try {
      await setBag({ date, amount: Number(bag) || 0 });
      setMsg({ t: "Bag cash amount saved successfully!", ok: true });
      await load();
    } catch (er) {
      setMsg({ t: er.message, ok: false });
    }
    setBusy(false);
  };

  return (
    <div className="page-wrapper">
      {/* Session Header */}
      <section className="session-bar">
        <div className="session-left">
          <div className="session-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </div>
          <div>
            <div className="session-title">Daily Cash Accounts</div>
            <div className="session-desc">Day ledger blocks, Box Amount, Bag Amount & Petty Cash</div>
          </div>
        </div>

        <div className="session-stat-card">
          <div className="session-stat-label">DAY BOX AMOUNT</div>
          <div className="session-stat-val mono text-amber">{inr(d?.box)}</div>
        </div>
      </section>

      {/* Date Filter & Quick Switcher */}
      <div className="daily-filter-card card glass-card">
        <div className="date-filter-row">
          <div className="date-input-group">
            <label className="filter-label">Select Date / தேதி:</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="input-date-filter"
            />
          </div>
          <div className="quick-date-chips">
            <button
              type="button"
              className={`chip-btn ${date === today() ? "active" : ""}`}
              onClick={() => setDate(today())}
            >
              Today (இன்று)
            </button>
            <button
              type="button"
              className={`chip-btn ${date === yesterday() ? "active" : ""}`}
              onClick={() => setDate(yesterday())}
            >
              Yesterday (நேற்று)
            </button>
          </div>
        </div>

        {msg.t && (
          <div className={`alert-banner ${msg.ok ? "alert-success" : "alert-error"}`} style={{ marginTop: 14 }}>
            <span className="alert-icon">{msg.ok ? "✓" : "⚠"}</span>
            <span>{msg.t}</span>
          </div>
        )}

        {d && !d.exists && (
          <div className="empty-day-banner">
            <span className="empty-icon">📅</span>
            <div>
              <b>No block exists for this day yet.</b>
              <p>The daily block will be created automatically when you record your first payment or manual entry.</p>
            </div>
          </div>
        )}
      </div>

      {/* 3 Metric Cards for Box, Bag, A/C */}
      {d?.exists && (
        <div className="daily-kpi-grid">
          <div className="kpi-metric-card border-blue">
            <div className="metric-header">
              <span className="metric-icon">📦</span>
              <span className="metric-tag">NET CASH</span>
            </div>
            <div className="metric-label">BOX AMOUNT</div>
            <div className="metric-val mono text-blue">{inr(d.box)}</div>
            <div className="metric-sub">Total Received minus Total Paid</div>
          </div>

          <div className="kpi-metric-card border-emerald">
            <div className="metric-header">
              <span className="metric-icon">💰</span>
              <span className="metric-tag">IN HAND</span>
            </div>
            <div className="metric-label">BAG AMOUNT</div>
            <div className="metric-val mono text-emerald">{inr(d.bag)}</div>
            <div className="metric-sub">Physical cash counted in collection bag</div>
          </div>

          <div className="kpi-metric-card border-violet">
            <div className="metric-header">
              <span className="metric-icon">🏦</span>
              <span className="metric-tag">BANK / DIFFERENCE</span>
            </div>
            <div className="metric-label">A/C AMOUNT</div>
            <div className="metric-val mono text-violet">{inr(d.ac)}</div>
            <div className="metric-sub">Box Amount minus Bag Amount</div>
          </div>
        </div>
      )}

      {/* Daily Ledger Table */}
      {d?.exists && (
        <div className="card glass-card ledger-card">
          <div className="card-header flex-between">
            <div>
              <h2 className="card-title">Daily Cash Transactions</h2>
              <p className="card-subtitle">Transactions recorded for {date} (Month tab: {d.tab || "—"})</p>
            </div>
            <div className="bag-quick-edit">
              <div className="currency-input-wrap compact">
                <span className="currency-prefix">₹</span>
                <input
                  type="text"
                  value={bag}
                  placeholder="Enter Bag Cash"
                  inputMode="decimal"
                  onChange={(e) => setBagAmt(e.target.value.replace(/[^0-9.]/g, ""))}
                  className="input-currency"
                />
              </div>
              <button
                type="button"
                className="btn-save-bag"
                onClick={saveBag}
                disabled={busy}
              >
                Save Bag
              </button>
            </div>
          </div>

          <div className="modern-table-wrapper">
            <table className="modern-table">
              <thead>
                <tr>
                  <th style={{ width: 60 }}>S.No</th>
                  <th>Particulars / விபரம்</th>
                  <th style={{ textAlign: "right" }}>Received (வரவு)</th>
                  <th style={{ textAlign: "right" }}>Paid (பற்று)</th>
                </tr>
              </thead>
              <tbody>
                {/* B/F Row */}
                <tr className="bf-row">
                  <td><span className="sno-tag bf">B/F</span></td>
                  <td>
                    <b>B/F (Brought Forward from previous day's Box Amount)</b>
                  </td>
                  <td style={{ textAlign: "right" }} className="mono text-emerald">
                    <b>{inr(d.bf)}</b>
                  </td>
                  <td style={{ textAlign: "right" }}>—</td>
                </tr>

                {/* Rows */}
                {d.rows.map((r) => (
                  <tr key={r.row} className="data-row">
                    <td><span className="sno-tag">#{r.sno || r.row}</span></td>
                    <td className="particulars-cell">
                      {r.particulars.startsWith("HP-") ? (
                        <span className="hp-trans-tag">{r.particulars}</span>
                      ) : (
                        <span>{r.particulars}</span>
                      )}
                    </td>
                    <td style={{ textAlign: "right" }} className="mono font-semibold">
                      {r.received ? <span className="text-emerald">+{inr(r.received)}</span> : "—"}
                    </td>
                    <td style={{ textAlign: "right" }} className="mono font-semibold">
                      {r.paid ? <span className="text-rose">-{inr(r.paid)}</span> : "—"}
                    </td>
                  </tr>
                ))}

                {/* Totals Row */}
                <tr className="totals-footer-row">
                  <td></td>
                  <td>
                    <b>TOTAL (மொத்தம்)</b>
                  </td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-emerald">
                    {inr(d.totals.received)}
                  </td>
                  <td style={{ textAlign: "right" }} className="mono font-bold text-rose">
                    {inr(d.totals.paid)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Manual Line Form */}
      <form className="card glass-card manual-entry-card" onSubmit={add}>
        <div className="card-header">
          <div className="card-title-wrap">
            <span className="card-icon-tag">+</span>
            <div>
              <h2 className="card-title">Add Manual Entry to Daily Accounts</h2>
              <p className="card-subtitle">
                Record other cash movements (Rent, Salary, DL Loans, Cheetu, Office Expenses)
              </p>
            </div>
          </div>
        </div>

        <div className="manual-form-grid">
          {/* Segmented type */}
          <div className="type-toggle-section">
            <label className="field-lbl">
              <span className="field-en">Transaction Type</span>
            </label>
            <div className="seg-switch">
              <button
                type="button"
                className={`seg-btn green ${kind === "received" ? "active" : ""}`}
                onClick={() => setKind("received")}
              >
                ↓ Received (வரவு)
              </button>
              <button
                type="button"
                className={`seg-btn red ${kind === "paid" ? "active" : ""}`}
                onClick={() => setKind("paid")}
              >
                ↑ Paid (பற்று)
              </button>
            </div>
          </div>

          {/* Amount */}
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
                onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))}
                placeholder="0"
                className="input-currency"
              />
            </div>
          </div>

          {/* Particulars with quick suggestions */}
          <div className="particulars-input-section full-col">
            <label className="field-lbl">
              <span className="field-en">Particulars (Description)</span>
              <span className="field-ta" lang="ta">விபரம்</span>
            </label>
            <input
              type="text"
              value={part}
              onChange={(e) => setPart(e.target.value)}
              placeholder="e.g. DL-18 PAID RAJENDIRAN or SHOP RENT"
              className="input-primary"
            />
            <div className="quick-tags-strip">
              <span className="quick-tag-label">Quick suggestions:</span>
              {QUICK_PARTICULARS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="suggestion-chip"
                  onClick={() => setPart(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="manual-form-actions">
          <button
            type="submit"
            className="btn-primary-action"
            disabled={busy}
          >
            {busy ? "Writing to Daily Sheet…" : "✓ Add to Daily Accounts"}
          </button>
        </div>
      </form>
    </div>
  );
}
