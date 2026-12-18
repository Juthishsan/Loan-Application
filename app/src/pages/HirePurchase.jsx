import { useState, useEffect, useId } from "react";
import { listHpCustomers, lookupCustomer, savePayment, deletePayment, updatePayment, getDailySession } from "../services/api.js";


const A = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
const B = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
const two = (n) => (n < 20 ? A[n] : B[Math.floor(n / 10)] + (n % 10 ? " " + A[n % 10] : ""));
const words = (n) => {
  n = Math.floor(n);
  if (!n) return "";
  const p = [], cr = Math.floor(n / 1e7), lk = Math.floor(n / 1e5) % 100, th = Math.floor(n / 1e3) % 100, hu = Math.floor(n / 100) % 10, r = n % 100;
  if (cr) p.push(two(cr) + " Crore");
  if (lk) p.push(two(lk) + " Lakh");
  if (th) p.push(two(th) + " Thousand");
  if (hu) p.push(A[hu] + " Hundred");
  if (r) p.push(two(r));
  return p.join(" ") + " Rupees Only";
};

const num = (v) => parseFloat(v) || 0;
const inr = (v) => "₹ " + num(v).toLocaleString("en-IN");
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const dmy = (iso) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return "—";
  const [y, m, d] = String(iso).split("-");
  return `${d}.${m}.${y.slice(2)}`;
};
const dmyToIso = (s) => {
  const str = String(s ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const m = str.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (!m) return "";
  const y = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
};
const daysBetween = (payIso, dueIso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payIso || "") || !/^\d{4}-\d{2}-\d{2}$/.test(dueIso || "")) return -1;
  if (payIso < dueIso) return -1;
  const t = (x) => { const [y, m, d] = x.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(payIso) - t(dueIso)) / 864e5);
};
const getLast = () => { try { return Number(localStorage.getItem("skmt-last-rno")) || 0; } catch { return 0; } };
const HP_SESSION_KEY = "skmt-hp-session";
const getSavedHpSession = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(HP_SESSION_KEY) || "null");
    if (raw && raw.date === today()) return Number(raw.total) || 0;
  } catch {}
  return 0;
};
const saveHpSession = (total) => {
  try {
    localStorage.setItem(HP_SESSION_KEY, JSON.stringify({ date: today(), total: Math.max(0, Number(total) || 0) }));
  } catch {}
};

function Field({ en, ta, children, wide, badge }) {
  const id = useId();
  return (
    <div className={`field-group ${wide ? "wide" : ""}`}>
      <div className="field-label-row">
        <label htmlFor={id} className="field-lbl">
          <span className="field-en">{en}</span>
          <span className="field-ta" lang="ta">{ta}</span>
        </label>
        {badge && <span className="field-badge">{badge}</span>}
      </div>
      <div id={id} className="field-control">
        {children}
      </div>
    </div>
  );
}

function Receipt({ d }) {
  const row = (ta, en, v, cls = "") => (
    <div className={`receipt-table-row ${cls}`}>
      <div className="r-item">
        <span className="r-ta" lang="ta">{ta}</span>
        <span className="r-en">{en}</span>
      </div>
      <div className="r-val">{v ? inr(v) : "—"}</div>
    </div>
  );

  return (
    <div className="receipt-container">
      <div className="receipt-paper">
        <div className="receipt-sawtooth-top" />
        
        {/* Header */}
        <div className="receipt-header">
          <div className="receipt-seal-wrap">
            <img src="/skmt-logo.png" alt="SKMT Logo" className="receipt-seal-img" />
          </div>
          <div className="receipt-voucher-meta">
            <div className="receipt-badge-title">HIRE PURCHASE RECEIPT</div>
            <div className="receipt-meta-line">
              <span>HP No:</span> <b>{d.hp || "—"}</b>
            </div>
            <div className="receipt-meta-line highlight">
              <span>Receipt No:</span> <b>{d.rno || "—"}</b>
            </div>
          </div>
        </div>

        {/* Customer & Loan Meta */}
        <div className="receipt-info-grid">
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">தேதி / Date</span>
            <span className="r-info-val mono">{dmy(d.date)}</span>
          </div>
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">தவணை / Inst No.</span>
            <span className="r-info-val highlight-sno">#{d.sno || "—"}</span>
          </div>
          <div className="r-info-item full">
            <span className="r-info-label" lang="ta">பெயர் / Name</span>
            <span className="r-info-val bold">{d.name || "—"}</span>
          </div>
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">ஊர் / Place</span>
            <span className="r-info-val">{d.place || "—"}</span>
          </div>
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">வண்டி எண் / Vehicle</span>
            <span className="r-info-val mono">{d.vehicleNo || "—"}</span>
          </div>
        </div>

        {/* Amounts Table */}
        <div className="receipt-table">
          <div className="receipt-table-head">
            <span>விபரம் / Particulars</span>
            <span>தொகை / Amount</span>
          </div>
          {row("அசல் வரவு", "Principal (Asal)", d.principal)}
          {row("வட்டி வரவு", "Interest (Vatti)", d.interest)}
          {row("அசல் + வட்டி", "Due Amount", d.asalVatti, "subtotal-row")}
          {row("C.C. அபராதம்", "Late Fee (Penalty)", d.cc)}
          <div className="receipt-total-row">
            <div className="tot-lbl">
              <span lang="ta">மொத்தம்</span>
              <small>TOTAL RECEIVED</small>
            </div>
            <div className="tot-val">{d.total ? inr(d.total) : "₹ 0"}</div>
          </div>
        </div>

        {/* Amount in words */}
        <div className="receipt-words-box">
          <span className="words-prefix" lang="ta">ரூபாய்:</span>
          <span className="words-text">{words(d.total) || "Zero Rupees Only"}</span>
        </div>

        {/* Signatures */}
        <div className="receipt-signatures">
          <div className="sig-block">
            <div className="sig-line" />
            <span lang="ta">செலுத்துபவர்</span>
            <small>Customer Sign</small>
          </div>
          <div className="sig-block right">
            <div className="sig-line" />
            <span lang="ta">வசூலிப்பவர்</span>
            <small>Cashier / Manager</small>
          </div>
        </div>

        <div className="receipt-footer-note">
          Hire Purchase Receipt · SKMT Sivagiri · Thank you
        </div>

        <div className="receipt-sawtooth-bottom" />
      </div>
    </div>
  );
}

function Toast({ toast, onClose }) {
  if (!toast) return null;
  const isSuccess = toast.type === "success";
  const isError = toast.type === "error";
  const isWarning = toast.type === "warning";

  return (
    <div className={`toast-wrapper ${toast.type}`}>
      <div className="toast-card">
        <div className="toast-icon-circle">
          {isSuccess && (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          )}
          {isError && (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          )}
          {isWarning && (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          )}
        </div>
        <div className="toast-body">
          <div className="toast-title-text">{toast.title}</div>
          <div className="toast-msg-text">{toast.message}</div>
          {toast.details && <div className="toast-details-text">{toast.details}</div>}
        </div>
        <button
          type="button"
          className="toast-dismiss-btn"
          onClick={onClose}
          aria-label="Dismiss notification"
          title="Dismiss"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

function DeleteConfirmModal({ target, hp, onConfirm, onCancel, busy }) {
  if (!target) return null;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
          </div>
          <div>
            <h3 className="modal-heading">Delete Receipt #{target.rno}?</h3>
            <p className="modal-subheading">HP Loan #{hp} · Installment #{target.sno}</p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-meta-grid">
            <div className="modal-meta-cell">
              <span className="mm-label">RECEIPT NUMBER</span>
              <span className="mm-value mono">#{target.rno}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">PAY DATE</span>
              <span className="mm-value">{target.payDate || "—"}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">PRINCIPAL (ASAL)</span>
              <span className="mm-value mono text-blue">{target.dflt ? inr(target.dflt) : "₹ 0"}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">BALANCE AFTER</span>
              <span className="mm-value mono font-semibold">{target.balance ? inr(target.balance) : "₹ 0"}</span>
            </div>
          </div>

          <div className="modal-alert-box">
            <span className="alert-box-icon">⚠️</span>
            <div className="alert-box-text">
              <b>Permanent Removal:</b> This receipt will be completely wiped from the <b>HP sheet</b>, <b>Daily Accounts book</b>, <b>Asal & Vatti monthly sheet</b>, and <b>Late fees sheet</b>.
            </div>
          </div>
        </div>

        <div className="modal-footer-btns">
          <button
            type="button"
            className="btn-modal-cancel"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-modal-confirm-delete"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? (
              <>
                <span className="spinner-inline" />
                <span>Removing from sheets...</span>
              </>
            ) : (
              <>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18" />
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                  <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                </svg>
                <span>Yes, Delete Receipt</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function SaveConfirmModal({ open, data, onConfirm, onCancel, busy }) {
  if (!open || !data) return null;

  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog save-confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap save">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Confirm Save to Google Sheets</h3>
            <p className="modal-subheading">
              HP #{data.hpNo} · {data.name} · Installment #{data.sno} (Row {data.row})
            </p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-meta-grid">
            <div className="modal-meta-cell">
              <span className="mm-label">RECEIPT NO (R.NO)</span>
              <span className="mm-value mono">#{data.receiptNo}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">PAYMENT MODE</span>
              <span className="mm-value">{data.mode === "Cash" ? "💵 Cash" : "🏦 Bank A/C"}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">PAYMENT DATE</span>
              <span className="mm-value mono">{dmy(data.payDate)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">DUE DATE</span>
              <span className="mm-value mono">{dmy(data.dueDate)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">ASAL (PRINCIPAL)</span>
              <span className="mm-value mono text-blue">{inr(data.principal)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">VATTI (INTEREST)</span>
              <span className="mm-value mono text-emerald">{inr(data.interest)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">C.C. PENALTY</span>
              <span className={`mm-value mono ${data.cc > 0 ? "text-amber" : ""}`}>
                {data.cc > 0 ? inr(data.cc) : "₹ 0"}
              </span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">BALANCE AFTER</span>
              <span className="mm-value mono">
                {inr(data.balanceBefore)} → <b className="text-emerald">{inr(data.balanceAfter)}</b>
              </span>
            </div>
          </div>

          <div className="save-total-strip">
            <div>
              <div className="save-total-lbl">TOTAL RECEIVED</div>
              <div className="save-total-ta" lang="ta">மொத்த வரவு தொகை</div>
            </div>
            <div className="save-total-val mono">{inr(data.total)}</div>
          </div>

          <div className="save-sheets-box">
            <span className="save-sheets-title">SHEETS TO BE UPDATED:</span>
            <div className="save-sheets-list">
              <span className="save-sheet-pill">HP #{data.hpNo} (Row {data.row})</span>
              <span className="save-sheet-pill">Daily Accounts</span>
              <span className="save-sheet-pill">Monthly Asal &amp; Vatti</span>
              {data.cc > 0 && <span className="save-sheet-pill warn">Late Fees (C.C.)</span>}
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
                <span>Saving to Sheets…</span>
              </>
            ) : (
              <span>✓ Confirm &amp; Save</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditPaymentModal({ target, hp, onConfirm, onCancel, busy }) {
  const [form, setForm] = useState({
    receiptNo: "",
    date: "",
    dueDate: "",
    principal: "",
    interest: "",
    cc: "",
    balance: "",
    mode: "Cash",
  });
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!target) return;
    const pr = num(target.dflt);
    const dueAmt = num(target.dueAmt);
    const intr = Math.max(0, dueAmt - pr);
    setForm({
      receiptNo: target.rno || "",
      date: dmyToIso(target.payDate),
      dueDate: dmyToIso(target.dueDate),
      principal: String(pr),
      interest: String(intr),
      cc: String(num(target.penalty)),
      balance: target.balance || "0",
      mode: String(target.mode || "").toUpperCase().includes("A/C") ? "A/C" : "Cash",
    });
    setErr("");
  }, [target]);

  if (!target) return null;

  const pr = num(form.principal);
  const intr = num(form.interest);
  const ccVal = num(form.cc);
  const dueTotal = pr + intr;
  const grandTotal = dueTotal + ccVal;

  const submit = (e) => {
    e.preventDefault();
    if (!form.receiptNo.trim()) return setErr("Receipt number (R.No) is required.");
    if (!form.date) return setErr("Payment date is required.");
    if (grandTotal <= 0) return setErr("Total amount must be greater than 0.");
    setErr("");
    onConfirm({
      receiptNo: form.receiptNo.trim(),
      date: form.date,
      dueDate: form.dueDate,
      principal: pr,
      interest: intr,
      cc: ccVal,
      balance: form.balance.trim() || "0",
      mode: form.mode,
    });
  };

  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog save-confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap save">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Edit Payment Entry #{target.sno}</h3>
            <p className="modal-subheading">HP #{hp} · Row {target.row} · Receipt #{target.rno}</p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <form onSubmit={submit} noValidate>
          <div className="modal-body-content">
            {err && (
              <div className="alert-banner alert-error" style={{ marginTop: 0, marginBottom: 12 }}>
                <span className="alert-icon">⚠</span>
                <span>{err}</span>
              </div>
            )}

            <div className="fields-grid-2">
              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Receipt No (R.No)</span></label>
                <input
                  type="text"
                  value={form.receiptNo}
                  onChange={(e) => setForm((p) => ({ ...p, receiptNo: e.target.value }))}
                  className="input-primary"
                />
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Mode</span></label>
                <div className="mode-toggle-group">
                  <button
                    type="button"
                    className={`mode-btn ${form.mode === "Cash" ? "active" : ""}`}
                    onClick={() => setForm((p) => ({ ...p, mode: "Cash" }))}
                  >
                    💵 Cash
                  </button>
                  <button
                    type="button"
                    className={`mode-btn ${form.mode === "A/C" ? "active" : ""}`}
                    onClick={() => setForm((p) => ({ ...p, mode: "A/C" }))}
                  >
                    🏦 A/C
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Pay Date</span></label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                  className="input-primary"
                />
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Due Date</span></label>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm((p) => ({ ...p, dueDate: e.target.value }))}
                  className="input-primary"
                />
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Principal (Asal)</span></label>
                <div className="currency-input-wrap">
                  <span className="currency-prefix">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.principal}
                    onChange={(e) => setForm((p) => ({ ...p, principal: e.target.value.replace(/[^0-9.]/g, "") }))}
                    className="input-currency"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Interest (Vatti)</span></label>
                <div className="currency-input-wrap">
                  <span className="currency-prefix">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.interest}
                    onChange={(e) => setForm((p) => ({ ...p, interest: e.target.value.replace(/[^0-9.]/g, "") }))}
                    className="input-currency"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Penalty (C.C.)</span></label>
                <div className="currency-input-wrap">
                  <span className="currency-prefix">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.cc}
                    onChange={(e) => setForm((p) => ({ ...p, cc: e.target.value.replace(/[^0-9.]/g, "") }))}
                    className="input-currency"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Balance</span></label>
                <input
                  type="text"
                  value={form.balance}
                  onChange={(e) => setForm((p) => ({ ...p, balance: e.target.value }))}
                  placeholder="e.g. 13500 or NIL"
                  className="input-primary mono"
                />
              </div>
            </div>

            <div className="save-total-strip">
              <div>
                <div className="save-total-lbl">UPDATED TOTAL (DUE: {inr(dueTotal)})</div>
                <div className="save-total-ta" lang="ta">மொத்த வரவு தொகை</div>
              </div>
              <div className="save-total-val mono">{inr(grandTotal)}</div>
            </div>
          </div>

          <div className="modal-footer-btns">
            <button type="button" className="btn-modal-cancel" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn-modal-confirm-save" disabled={busy}>
              {busy ? (
                <>
                  <span className="spinner-inline" />
                  <span>Updating Sheets…</span>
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

export default function App() {
  const [hp, setHp] = useState("");
  const [c, setC] = useState(null);
  const [f, setF] = useState({
    receiptNo: getLast() ? String(getLast() + 1) : "",
    date: today(),
    place: "",
    principal: "",
    interest: "",
    cc: "",
    mode: "Cash",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ t: "", ok: false });
  const [session, setSession] = useState(() => getSavedHpSession());
  const [ccManual, setCcManual] = useState(null);
  const [showHistory, setShowHistory] = useState(true);
  const [showAllPayments, setShowAllPayments] = useState(false);
  const [mobileReceiptTab, setMobileReceiptTab] = useState(false);
  const [toast, setToast] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Smart HP search autocomplete & directory drawer
  const [directory, setDirectory] = useState([]);
  const [dirLoading, setDirLoading] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [dirFilter, setDirFilter] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);

  const showToast = (type, title, message, details = "") => {
    setToast({ type, title, message, details, id: Date.now() });
    setMsg({ t: message, ok: type !== "error" });
  };

  useEffect(() => {
    let cancelled = false;
    getDailySession(today())
      .then((res) => {
        if (cancelled || typeof res?.hp !== "number") return;
        setSession(res.hp);
        saveHpSession(res.hp);
      })
      .catch(() => {});
    listHpCustomers()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.list)) setDirectory(res.list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast(null);
    }, toast.type === "error" ? 8000 : 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const set = (k) => (e) => {
    const val = e.target.value;
    if (k === "date") setCcManual(null);
    setF((p) => ({ ...p, [k]: val }));
  };
  const money = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value.replace(/[^0-9.]/g, "") }));

  const load = async (code) => {
    const d = await lookupCustomer(code);
    setC(d);
    setCcManual(null);
    setF((p) => ({
      ...p,
      place: d.address || "",
      principal: String(d.scheduled?.principal || ""),
      interest: String(d.scheduled?.interest || ""),
      cc: "",
    }));
    const resolvedNo = String(d.hpNo || code).replace(/\D/g, "");
    if (resolvedNo) {
      setDirectory((prev) => {
        const idx = prev.findIndex((x) => x.hpNo === resolvedNo);
        const updated = {
          hpNo: resolvedNo,
          label: `HP-${resolvedNo}`,
          title: `HP-${resolvedNo}`,
          name: d.name || "",
          vehicleNo: d.vehicleNo || "",
          phone: d.phones?.[0] || "",
          balance: d.balance,
        };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], ...updated };
          return copy;
        }
        return [updated, ...prev];
      });
    }
    return d;
  };

  const search = async (overrideCode) => {
    const code = String(overrideCode ?? hp).trim();
    if (!code) {
      showToast("error", "Input Required", "Enter an HP number, customer name, phone, or vehicle number.");
      return;
    }
    setShowSuggestions(false);
    setShowDirectory(false);
    setBusy(true);
    setMsg({ t: "", ok: false });
    try {
      const d = await load(code);
      if (overrideCode || !/^\d+$/.test(code.replace(/^HP[-.\s]*/i, ""))) {
        setHp(String(d.hpNo || code).replace(/\D/g, "") || code);
      }
    } catch (e) {
      setC(null);
      showToast("error", "Customer Not Found", e.message || "No Google Sheet found for this search");
    }
    setBusy(false);
  };

  const toggleDirectory = async () => {
    const next = !showDirectory;
    setShowDirectory(next);
    setShowSuggestions(false);
    if (next && directory.length === 0) {
      setDirLoading(true);
      try {
        const res = await listHpCustomers();
        setDirectory(res.list || []);
      } catch (e) {
        showToast("error", "Directory Load Failed", e.message);
      }
      setDirLoading(false);
    }
  };

  const matchItem = (item, query) => {
    const q = query.toLowerCase().trim();
    if (!q) return true;
    return (
      String(item.hpNo).toLowerCase().includes(q) ||
      String(item.label).toLowerCase().includes(q) ||
      String(item.name || "").toLowerCase().includes(q) ||
      String(item.vehicleNo || "").toLowerCase().includes(q) ||
      String(item.phone || "").includes(q)
    );
  };

  const suggestions = hp.trim()
    ? directory.filter((item) => matchItem(item, hp)).slice(0, 8)
    : [];

  const filteredDir = directory.filter((item) => matchItem(item, dirFilter));

  const rule = c?.rule || { grace: 5, rate: 10 };
  const diff = c?.nextDueDate ? daysBetween(f.date, c.nextDueDate) : -1;
  const daysLate = diff >= 0 ? diff + 1 : 0;
  const autoCc = daysLate > rule.grace ? daysLate * rule.rate : 0;
  const cc = ccManual !== null ? num(ccManual) : autoCc;
  const principal = num(f.principal);
  const interest = num(f.interest);
  const asalVatti = principal + interest;
  const total = asalVatti + cc;
  const balanceAfter = c ? Math.max(0, c.balance - principal) : 0;

  const save = (e) => {
    e.preventDefault();
    let t = "";
    if (!c) t = "Please search and select a customer HP number first.";
    else if (!c.next) t = "All installment rows in this customer's sheet are filled.";
    else if (!f.date) t = "Please select the payment date.";
    else if (!f.receiptNo) t = "Receipt number (R.NO) is required.";
    else if (total <= 0) t = "Please enter principal and interest amount.";
    else if (Math.round(principal * 100) > Math.round(c.balance * 100)) t = `Principal (₹${principal}) cannot exceed the balance (₹${c.balance}).`;

    if (t) {
      showToast("error", "Validation Failed", t);
      return;
    }

    setConfirmSaveOpen(true);
  };

  const confirmAndSave = async () => {
    setBusy(true);
    try {
      const r = await savePayment({
        hpNo: hp.trim(),
        receiptNo: f.receiptNo,
        date: f.date,
        principal,
        interest,
        ...(ccManual !== null ? { cc: num(ccManual) } : {}),
        mode: f.mode,
      });

      setConfirmSaveOpen(false);
      try {
        localStorage.setItem("skmt-last-rno", String(Number(f.receiptNo) || 0));
      } catch {}

      if (f.date === today()) {
        setSession((s) => {
          const next = s + total;
          saveHpSession(next);
          return next;
        });
        getDailySession(today())
          .then((res) => {
            if (typeof res?.hp === "number") {
              setSession(res.hp);
              saveHpSession(res.hp);
            }
          })
          .catch(() => {});
      }
      const savedRno = f.receiptNo;
      await load(hp.trim());
      setF((p) => ({
        ...p,
        receiptNo: Number(p.receiptNo) ? String(Number(p.receiptNo) + 1) : "",
      }));

      // Automatically scroll smoothly to top
      window.scrollTo({ top: 0, behavior: "smooth" });

      // Display high-impact success message
      const hasWarnings = Boolean(r.warnings?.length);
      showToast(
        hasWarnings ? "warning" : "success",
        hasWarnings ? "Payment Saved with Warnings" : "Payment Recorded Successfully!",
        `Receipt #${savedRno} recorded in row ${r.row}. New customer balance: ${inr(r.balanceAfter)}.`,
        hasWarnings ? r.warnings.join(" • ") : ""
      );
    } catch (er) {
      setConfirmSaveOpen(false);
      showToast("error", "Payment Submission Failed", er.message || "Failed to record payment in Google Sheets");
    }
    setBusy(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusy(true);
    setMsg({ t: "", ok: false });
    try {
      const r = await deletePayment(hp.trim(), target.rno);
      setDeleteTarget(null);
      if (target.payDate === dmy(today())) {
        const removedTotal = num(target.dueAmt) + num(target.penalty);
        setSession((s) => {
          const next = Math.max(0, s - removedTotal);
          saveHpSession(next);
          return next;
        });
        getDailySession(today())
          .then((res) => {
            if (typeof res?.hp === "number") {
              setSession(res.hp);
              saveHpSession(res.hp);
            }
          })
          .catch(() => {});
      }
      await load(hp.trim());

      const hasWarnings = Boolean(r.warnings?.length);
      showToast(
        hasWarnings ? "warning" : "success",
        hasWarnings ? "Receipt Deleted with Warnings" : "Receipt Deleted Successfully!",
        `Receipt #${target.rno} has been completely removed from all ledger sheets.`,
        hasWarnings ? r.warnings.join(" • ") : ""
      );
    } catch (er) {
      showToast("error", "Delete Failed", er.message || "Could not delete receipt from sheets");
    }
    setBusy(false);
  };

  const handleConfirmEdit = async (payload) => {
    if (!editTarget) return;
    const target = editTarget;
    setBusy(true);
    setMsg({ t: "", ok: false });
    try {
      const r = await updatePayment(hp.trim(), target.row, payload);
      setEditTarget(null);
      await load(hp.trim());
      getDailySession(today())
        .then((res) => {
          if (typeof res?.hp === "number") {
            setSession(res.hp);
            saveHpSession(res.hp);
          }
        })
        .catch(() => {});

      const hasWarnings = Boolean(r.warnings?.length);
      showToast(
        hasWarnings ? "warning" : "success",
        hasWarnings ? "Entry Updated with Warnings" : "Payment Entry Updated!",
        `Installment #${target.sno} (Receipt #${payload.receiptNo}) updated in row ${r.row}.`,
        hasWarnings ? r.warnings.join(" • ") : ""
      );
    } catch (er) {
      showToast("error", "Update Failed", er.message || "Could not update entry in Google Sheets");
    }
    setBusy(false);
  };

  const ro = (v, placeholder = "—") => (
    <input value={v ?? ""} readOnly tabIndex={-1} className="input-readonly" placeholder={placeholder} />
  );

  const installmentPct = c && c.months ? Math.min(100, Math.round(((c.payments?.length || 0) / c.months) * 100)) : 0;

  return (
    <div className="page-wrapper">
      {/* Toast Notification Popup */}
      <Toast toast={toast} onClose={() => setToast(null)} />

      {/* Modern Delete Confirmation Dialog */}
      <DeleteConfirmModal
        target={deleteTarget}
        hp={hp.trim()}
        onConfirm={handleConfirmDelete}
        onCancel={() => !busy && setDeleteTarget(null)}
        busy={busy}
      />

      {/* Modern Edit Entry Dialog */}
      <EditPaymentModal
        target={editTarget}
        hp={c?.hpNo || hp.trim()}
        onConfirm={handleConfirmEdit}
        onCancel={() => !busy && setEditTarget(null)}
        busy={busy}
      />

      {/* Modern Save Confirmation Dialog */}
      <SaveConfirmModal
        open={confirmSaveOpen}
        data={
          c
            ? {
                hpNo: c.hpNo || hp.trim(),
                name: c.name,
                sno: c.next?.sno,
                row: c.next?.row,
                receiptNo: f.receiptNo,
                mode: f.mode,
                payDate: f.date,
                dueDate: c.nextDueDate,
                principal,
                interest,
                cc,
                total,
                balanceBefore: c.balance,
                balanceAfter,
              }
            : null
        }
        onConfirm={confirmAndSave}
        onCancel={() => !busy && setConfirmSaveOpen(false)}
        busy={busy}
      />

      {/* Session Banner */}
      <section className="session-bar">
        <div className="session-left">
          <div className="session-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
          </div>
          <div>
            <div className="session-title">Hire Purchase (HP) Portal</div>
            <div className="session-desc">Record HP customer installment &amp; synchronize with all 4 Google Sheets</div>
          </div>
        </div>
        <div className="session-stat-card">
          <div className="session-stat-label">TODAY'S SESSION COLLECTED</div>
          <div className="session-stat-val mono">{inr(session)}</div>
        </div>
      </section>

      {/* Mobile Switcher (Form vs Receipt) */}
      <div className="mobile-view-toggle">
        <button
          type="button"
          className={`toggle-btn ${!mobileReceiptTab ? "active" : ""}`}
          onClick={() => setMobileReceiptTab(false)}
        >
          📝 HP Entry Form
        </button>
        <button
          type="button"
          className={`toggle-btn ${mobileReceiptTab ? "active" : ""}`}
          onClick={() => setMobileReceiptTab(true)}
        >
          🧾 Receipt Preview {total > 0 && <span className="badge-dot" />}
        </button>
      </div>

      <div className="main-grid">
        {/* Left Column: Form & Customer Details */}
        <div className={`form-column ${mobileReceiptTab ? "mobile-hidden" : ""}`}>
          
          {/* Customer Lookup Card */}
          <div className="card glass-card">
            <div className="card-header flex-between">
              <div className="card-title-wrap">
                <span className="card-icon-tag">01</span>
                <div>
                  <h2 className="card-title">HP Customer Lookup</h2>
                  <p className="card-subtitle" lang="ta">HP எண், பெயர், போன் அல்லது வண்டி எண் மூலம் தேடுங்கள்</p>
                </div>
              </div>
              <button
                type="button"
                className={`btn-browse-dl ${showDirectory ? "active" : ""}`}
                onClick={toggleDirectory}
              >
                {showDirectory ? "✕ Close List" : "📋 Browse HP List"}
              </button>
            </div>

            <div className="search-autocomplete-wrap">
              <div className="search-bar-wrap">
                <div className="search-input-box">
                  <span className="search-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    value={hp}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                    onChange={(e) => {
                      setHp(e.target.value);
                      setC(null);
                      setCcManual(null);
                      setShowSuggestions(true);
                      setActiveSuggestion(-1);
                    }}
                    placeholder="Search by HP No, Name, Phone, or Vehicle (e.g. 550, Karthik, TN45)"
                    className="search-input"
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" && suggestions.length > 0) {
                        e.preventDefault();
                        setShowSuggestions(true);
                        setActiveSuggestion((i) => Math.min(i + 1, suggestions.length - 1));
                      } else if (e.key === "ArrowUp" && suggestions.length > 0) {
                        e.preventDefault();
                        setActiveSuggestion((i) => Math.max(i - 1, 0));
                      } else if (e.key === "Escape") {
                        setShowSuggestions(false);
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        if (showSuggestions && activeSuggestion >= 0 && suggestions[activeSuggestion]) {
                          search(suggestions[activeSuggestion].hpNo);
                        } else {
                          search();
                        }
                      }
                    }}
                  />
                  {hp && (
                    <button type="button" className="clear-btn" onClick={() => { setHp(""); setC(null); setCcManual(null); setShowSuggestions(false); }}>
                      ✕
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-search"
                  onClick={() => search()}
                  disabled={busy}
                >
                  {busy ? (
                    <span className="spinner-inline" />
                  ) : (
                    <>
                      <span>Search</span>
                      <span className="shortcut-tag">↵</span>
                    </>
                  )}
                </button>
              </div>

              {showSuggestions && suggestions.length > 0 && !c && (
                <div className="search-suggestions-dropdown" role="listbox">
                  {suggestions.map((item, idx) => (
                    <button
                      key={item.hpNo}
                      type="button"
                      className={`search-suggestion-item ${idx === activeSuggestion ? "active" : ""}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        search(item.hpNo);
                      }}
                    >
                      <span className="ss-badge">{item.label}</span>
                      <div className="ss-main">
                        <span className="ss-name">{item.name || item.title}</span>
                        {(item.vehicleNo || item.phone) && (
                          <span className="ss-meta">
                            {[item.vehicleNo, item.phone].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </div>
                      {item.balance !== null && item.balance !== undefined && (
                        <span className="ss-bal mono">{inr(item.balance)}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showDirectory && (
              <div className="dl-directory-drawer">
                <div className="dl-dir-top">
                  <input
                    type="text"
                    value={dirFilter}
                    onChange={(e) => setDirFilter(e.target.value)}
                    placeholder="Filter by HP number, name, vehicle, or phone..."
                    className="dl-dir-filter"
                  />
                  <span className="dl-dir-count">{filteredDir.length} accounts</span>
                </div>
                {dirLoading ? (
                  <div className="dl-dir-loading">Loading HP directory…</div>
                ) : (
                  <div className="dl-dir-grid">
                    {filteredDir.map((item) => (
                      <button
                        key={item.hpNo}
                        type="button"
                        className={`dl-dir-chip ${String(c?.hpNo || "").replace(/\D/g, "") === item.hpNo ? "selected" : ""}`}
                        onClick={() => search(item.hpNo)}
                      >
                        <span className="dl-dir-no">{item.label}</span>
                        <span className="dl-dir-name">{item.name || item.vehicleNo || "—"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {msg.t && (
              <div className={`alert-banner ${msg.ok ? "alert-success" : "alert-error"}`}>
                <span className="alert-icon">{msg.ok ? "✓" : "⚠"}</span>
                <span>{msg.t}</span>
              </div>
            )}

            {/* Found Customer Details */}
            {c && (
              <div className="customer-profile-card">
                <div className="cust-header">
                  <div className="cust-avatar">
                    {(c.name || "C").charAt(0).toUpperCase()}
                  </div>
                  <div className="cust-main-info">
                    <div className="cust-name-row">
                      <span className="cust-name">{c.name}</span>
                      <span className="cust-status-badge active">
                        {c.status || "ACTIVE LOAN"}
                      </span>
                    </div>
                    <div className="cust-sub-row">
                      <span className="hp-pill">HP #{c.hpNo || hp}</span>
                      {c.vehicleNo && <span className="vehicle-pill">{c.vehicleNo}</span>}
                      {c.vehicleName && <span className="model-pill">{c.vehicleName} {c.model ? `(${c.model})` : ""}</span>}
                    </div>
                  </div>
                </div>

                {/* 4 KPI Metrics */}
                <div className="cust-kpis">
                  <div className="kpi-card">
                    <span className="kpi-lbl">LOAN AMOUNT</span>
                    <span className="kpi-val mono">{inr(c.hpAmount)}</span>
                    <span className="kpi-sub">Date: {c.hpDate || "—"}</span>
                  </div>
                  <div className="kpi-card highlight-kpi">
                    <span className="kpi-lbl">CURRENT BALANCE</span>
                    <span className="kpi-val mono alert-val">{inr(c.balance)}</span>
                    <span className="kpi-sub">Due monthly: {c.split || inr(c.dueAmount)}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-lbl">INSTALLMENT</span>
                    <span className="kpi-val mono">#{c.next?.sno || "—"}</span>
                    <span className="kpi-sub">Next due: {c.nextDueDate ? dmy(c.nextDueDate) : "—"}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-lbl">PROGRESS</span>
                    <span className="kpi-val mono">{(c.payments?.length || 0)} / {c.months}</span>
                    <div className="mini-progress-track">
                      <div className="mini-progress-bar" style={{ width: `${installmentPct}%` }} />
                    </div>
                  </div>
                </div>

                {/* Address & Co-obligant details */}
                <div className="cust-contact-grid">
                  <div className="contact-item">
                    <span className="contact-label">📍 ADDRESS / WORK:</span>
                    <span className="contact-value">
                      {c.address || "—"} {c.landmark ? `(LM: ${c.landmark})` : ""} {c.work ? `• Work: ${c.work}` : ""}
                    </span>
                  </div>
                  {(c.phones?.length || 0) > 0 && (
                    <div className="contact-item">
                      <span className="contact-label">📞 PHONES:</span>
                      <span className="contact-value">
                        {c.phones.map((p, i) => (
                          <a key={i} href={`tel:${p}`} className="phone-link">
                            {p}
                          </a>
                        ))}
                      </span>
                    </div>
                  )}
                  {c.coName && (
                    <div className="contact-item">
                      <span className="contact-label">👤 CO-OBLIGANT:</span>
                      <span className="contact-value">
                        {c.coName} {c.coPhones?.length ? `(${c.coPhones.join(", ")})` : ""}
                      </span>
                    </div>
                  )}
                </div>

                {/* Past Installments Collapsible */}
                {(c.payments?.length || 0) > 0 && (
                  <div className="cust-history-box">
                    <button
                      type="button"
                      className="history-toggle-btn"
                      onClick={() => setShowHistory(!showHistory)}
                    >
                      <span>Past Payment History ({c.payments.length} installments)</span>
                      <span>{showHistory ? "▲ Hide" : "▼ Show"}</span>
                    </button>
                    {showHistory && (
                      <div className="history-table-wrap">
                        <table className="modern-table history-table">
                          <thead>
                            <tr>
                              <th style={{ width: "45px" }}>S.No</th>
                              <th>Due Date</th>
                              <th>Due Amt</th>
                              <th>R.No</th>
                              <th>Pay Date</th>
                              <th>Principal</th>
                              <th>Balance</th>
                              <th>Penalty</th>
                              <th style={{ width: "85px", textAlign: "center" }}>Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(showAllPayments ? c.payments : c.payments.slice(-5)).map((p) => {
                              const isLatest = p.row === c.payments[c.payments.length - 1].row;
                              return (
                                <tr key={p.row}>
                                  <td><span className="sno-tag">#{p.sno}</span></td>
                                  <td>{p.dueDate}</td>
                                  <td className="mono">{p.dueAmt}</td>
                                  <td><b className="rno-badge">{p.rno}</b></td>
                                  <td>{p.payDate}</td>
                                  <td className="mono">{p.dflt}</td>
                                  <td className="mono font-semibold">{p.balance}</td>
                                  <td className="mono">{p.penalty || "0"}</td>
                                  <td style={{ textAlign: "center" }}>
                                    <div className="history-actions-cell">
                                      <button
                                        type="button"
                                        className="btn-edit-receipt"
                                        onClick={() => setEditTarget(p)}
                                        disabled={busy}
                                        title={`Edit entry #${p.sno} (Receipt #${p.rno})`}
                                      >
                                        <span>✎ Edit</span>
                                      </button>
                                      {isLatest && (
                                        <button
                                          type="button"
                                          className="btn-delete-receipt"
                                          onClick={() => setDeleteTarget(p)}
                                          disabled={busy}
                                          title={`Delete latest receipt #${p.rno}`}
                                        >
                                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M3 6h18" />
                                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                                            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                            <line x1="10" y1="11" x2="10" y2="17" />
                                            <line x1="14" y1="11" x2="14" y2="17" />
                                          </svg>
                                          <span>Delete</span>
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {showHistory && c.payments.length > 5 && (
                      <button
                        type="button"
                        className="btn-show-all-rows"
                        onClick={() => setShowAllPayments(!showAllPayments)}
                      >
                        {showAllPayments
                          ? "Show latest 5 rows only"
                          : `Show all ${c.payments.length} installments`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Payment Form */}
          <form className="card glass-card" onSubmit={save} noValidate>
            <div className="card-header">
              <div className="card-title-wrap">
                <span className="card-icon-tag">02</span>
                <div>
                  <h2 className="card-title">Hire Purchase Installment &amp; Voucher</h2>
                  <p className="card-subtitle" lang="ta">தவணை &amp; ரசீது விவரங்கள்</p>
                </div>
              </div>
            </div>

            <div className="form-sections-grid">
              {/* Receipt & Dates */}
              <div className="form-subheading">
                <span>Receipt & Dates</span>
              </div>
              <div className="fields-grid-2">
                <Field en="Receipt No. (R.NO)" ta="ரசீது எண்" badge="Auto-incremented">
                  <input
                    type="text"
                    value={f.receiptNo}
                    onChange={set("receiptNo")}
                    inputMode="numeric"
                    placeholder="e.g. 104"
                    className="input-primary"
                  />
                </Field>

                <Field en="Payment Date" ta="செலுத்தும் தேதி">
                  <input
                    type="date"
                    value={f.date}
                    onChange={set("date")}
                    className="input-primary"
                  />
                </Field>

                <Field en="Due Date" ta="நிலுவை தேதி">
                  {ro(c?.nextDueDate ? dmy(c.nextDueDate) : "", "Load customer first")}
                </Field>

                <Field en="Current Balance" ta="தற்போதைய மீதி">
                  {ro(c ? inr(c.balance) : "", "₹ 0")}
                </Field>
              </div>

              {/* Amounts Breakdown */}
              <div className="form-subheading">
                <span>Amount Breakdown (ரூபாய் விபரம்)</span>
              </div>
              <div className="fields-grid-2">
                <Field en="Asal (Principal)" ta="அசல் வரவு" badge="D.FAULT">
                  <div className="currency-input-wrap">
                    <span className="currency-prefix">₹</span>
                    <input
                      type="text"
                      value={f.principal}
                      onChange={money("principal")}
                      inputMode="decimal"
                      placeholder="0"
                      className="input-currency"
                    />
                  </div>
                </Field>

                <Field en="Vatti (Interest)" ta="வட்டி வரவு" badge="INTEREST">
                  <div className="currency-input-wrap">
                    <span className="currency-prefix">₹</span>
                    <input
                      type="text"
                      value={f.interest}
                      onChange={money("interest")}
                      inputMode="decimal"
                      placeholder="0"
                      className="input-currency"
                    />
                  </div>
                </Field>

                <Field en="Installment Total (Asal+Vatti)" ta="அசல் + வட்டி">
                  <div className="calculated-pill">
                    <span className="pill-lbl">Due Amt:</span>
                    <span className="pill-val mono">{inr(asalVatti)}</span>
                  </div>
                </Field>

                <Field en="C.C. Penalty (Late Fee)" ta="C.C. அபராதம்">
                  <div className="cc-input-group">
                    <div className="currency-input-wrap">
                      <span className="currency-prefix">₹</span>
                      <input
                        type="text"
                        value={ccManual !== null ? ccManual : autoCc ? String(autoCc) : ""}
                        onChange={(e) => setCcManual(e.target.value.replace(/[^0-9.]/g, ""))}
                        inputMode="decimal"
                        placeholder="0"
                        className="input-currency"
                      />
                    </div>
                    {ccManual !== null && (
                      <button
                        type="button"
                        className="btn-auto-cc"
                        onClick={() => setCcManual(null)}
                        title="Reset to rule-calculated penalty"
                      >
                        Reset Auto
                      </button>
                    )}
                  </div>
                </Field>
              </div>

              {/* Late fee info strip */}
              <div className="late-fee-status-strip">
                <div className="late-fee-icon">⏱</div>
                <div className="late-fee-text">
                  {!c ? (
                    <span>Customer not loaded yet.</span>
                  ) : diff < 0 ? (
                    <span className="text-success">Paid before due date — No penalty applicable.</span>
                  ) : daysLate <= rule.grace ? (
                    <span className="text-info">
                      Day {daysLate} (Due date = Day 1): <b>Within {rule.grace}-day grace period</b> — No penalty.
                    </span>
                  ) : (
                    <span className="text-warning">
                      Day {daysLate} (Due date = Day 1): <b>{daysLate} days × ₹{rule.rate} = {inr(daysLate * rule.rate)}</b> late fee applied.
                    </span>
                  )}
                </div>
              </div>

              {/* Payment Mode */}
              <div className="payment-mode-section">
                <label className="field-lbl">
                  <span className="field-en">Payment Mode</span>
                  <span className="field-ta" lang="ta">பணம் செலுத்தும் முறை</span>
                </label>
                <div className="mode-toggle-group">
                  <button
                    type="button"
                    className={`mode-btn ${f.mode === "Cash" ? "active" : ""}`}
                    onClick={() => setF((p) => ({ ...p, mode: "Cash" }))}
                  >
                    <span className="mode-icon">💵</span>
                    <span>Cash (ரொக்கம்)</span>
                  </button>
                  <button
                    type="button"
                    className={`mode-btn ${f.mode === "A/C" ? "active" : ""}`}
                    onClick={() => setF((p) => ({ ...p, mode: "A/C" }))}
                  >
                    <span className="mode-icon">🏦</span>
                    <span>Bank A/C (வங்கி கணக்கு)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Big Total Summary Box */}
            <div className="total-highlight-card">
              <div className="total-top-row">
                <div className="total-left-label">
                  <span className="tot-main-lbl">Total Received</span>
                  <span className="tot-ta-lbl" lang="ta">மொத்த வரவு தொகை</span>
                </div>
                <div className="total-big-figure mono">{inr(total)}</div>
              </div>
              <div className="total-words-row">
                <span className="words-icon">🗣</span>
                <span className="words-content">{words(total) || "Zero Rupees Only"}</span>
              </div>
              {c && (
                <div className="total-sub-meta">
                  <span>Balance Before: <b>{inr(c.balance)}</b></span>
                  <span>→</span>
                  <span>Balance After: <b className="highlight-balance">{inr(balanceAfter)}</b></span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="form-action-bar">
              <button
                type="submit"
                className="btn-primary-action"
                disabled={busy}
              >
                {busy ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Synchronizing Sheets…</span>
                  </>
                ) : (
                  <>
                    <span>💾 Save to Google Sheets</span>
                  </>
                )}
              </button>
              <button
                type="button"
                className="btn-secondary-action"
                onClick={() => window.print()}
              >
                <span>🖨 Print Receipt</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Receipt Preview */}
        <aside className={`receipt-column ${!mobileReceiptTab ? "mobile-hidden-receipt" : ""}`}>
          <div className="sticky-wrapper">
            <div className="receipt-column-header">
              <div className="r-col-title">
                <span>🧾 Official Receipt Preview</span>
                <span className="live-preview-pill">Live Preview</span>
              </div>
              <button
                type="button"
                className="btn-print-mini"
                onClick={() => window.print()}
                title="Print this receipt directly"
              >
                🖨 Print
              </button>
            </div>

            <Receipt
              d={{
                hp,
                rno: f.receiptNo,
                date: f.date,
                name: c?.name,
                place: f.place,
                vehicleNo: c?.vehicleNo,
                sno: c?.next?.sno,
                principal,
                interest,
                asalVatti,
                cc,
                total,
              }}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
