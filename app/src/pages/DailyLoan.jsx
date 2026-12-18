import { useState, useEffect, useId } from "react";
import {
  listDlCustomers,
  lookupDlCustomer,
  saveDlTransaction,
  deleteLatestDl,
  updateDlEntry,
  getDailySession,
} from "../services/api.js";

const A = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
const B = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
const two = (n) => (n < 20 ? A[n] : B[Math.floor(n / 10)] + (n % 10 ? " " + A[n % 10] : ""));
const words = (n) => {
  n = Math.floor(Math.abs(n));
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
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const dmy = (iso) => {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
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
const DL_SESSION_KEY = "skmt-dl-session";
const getSavedDlSession = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(DL_SESSION_KEY) || "null");
    if (raw && raw.date === today()) {
      return { in: Number(raw.in) || 0, out: Number(raw.out) || 0 };
    }
  } catch {}
  return { in: 0, out: 0 };
};
const saveDlSession = (stats) => {
  try {
    localStorage.setItem(
      DL_SESSION_KEY,
      JSON.stringify({
        date: today(),
        in: Math.max(0, Number(stats.in) || 0),
        out: Math.max(0, Number(stats.out) || 0),
      })
    );
  } catch {}
};

function Field({ en, ta, children, wide, badge }) {
  const id = useId();
  return (
    <div className={`field-group ${wide ? "wide" : ""}`}>
      <div className="field-label-row">
        <label htmlFor={id} className="field-lbl">
          <span className="field-en">{en}</span>
          {ta && <span className="field-ta" lang="ta">{ta}</span>}
        </label>
        {badge && <span className="field-badge">{badge}</span>}
      </div>
      <div id={id} className="field-control">
        {children}
      </div>
    </div>
  );
}

function DlVoucher({ d }) {
  const row = (ta, en, v, cls = "") => (
    <div className={`receipt-table-row ${cls}`}>
      <div className="r-item">
        <span className="r-ta" lang="ta">{ta}</span>
        <span className="r-en">{en}</span>
      </div>
      <div className="r-val">{v ? inr(v) : "—"}</div>
    </div>
  );

  const netLabel =
    d.netCash > 0 ? "NET RECEIVED" : d.netCash < 0 ? "NET PAID OUT" : "BALANCED";

  return (
    <div className="receipt-container">
      <div className="receipt-paper dl-voucher-paper">
        <div className="receipt-sawtooth-top" />

        <div className="receipt-header">
          <div className="receipt-seal-wrap">
            <img src="/skmt-logo.png" alt="SKMT Logo" className="receipt-seal-img" />
          </div>
          <div className="receipt-voucher-meta">
            <div className="receipt-badge-title dl-badge">DAILY LOAN VOUCHER</div>
            <div className="receipt-meta-line highlight">
              <span>DL No:</span> <b>{d.dlNo || "—"}</b>
            </div>
            <div className="receipt-meta-line">
              <span>Mode:</span> <b>{d.mode}</b>
            </div>
          </div>
        </div>

        <div className="receipt-info-grid">
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">தேதி / Date</span>
            <span className="r-info-val mono">{dmy(d.date)}</span>
          </div>
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">வரிசை / S.No</span>
            <span className="r-info-val highlight-sno">
              {d.closeSno ? `#${d.closeSno}` : "—"}
              {d.returnAmount > 0 ? ` → #${d.nextSno || "?"}` : ""}
            </span>
          </div>
          <div className="r-info-item full">
            <span className="r-info-label" lang="ta">பெயர் / Name</span>
            <span className="r-info-val bold">{d.name || "—"}</span>
          </div>
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">ஊர் / Place</span>
            <span className="r-info-val">{d.address || "—"}</span>
          </div>
          <div className="r-info-item">
            <span className="r-info-label" lang="ta">பரிந்துரை / Ref</span>
            <span className="r-info-val">{d.reference || "—"}</span>
          </div>
        </div>

        <div className="receipt-table">
          <div className="receipt-table-head">
            <span>விபரம் / Particulars</span>
            <span>தொகை / Amount</span>
          </div>
          {row("அசல் வரவு", "DL Principal Paid", d.closeAmount)}
          {row("வட்டி வரவு", "DL Interest Paid", d.interest)}
          {row("மொத்த வரவு", "Total Received", d.totalReceived, "subtotal-row")}
          {row("மறு / புதிய கடன்", "Return / New Loan Paid", d.returnAmount)}
          <div className="receipt-total-row">
            <div className="tot-lbl">
              <span lang="ta">நிகர தொகை</span>
              <small>{netLabel}</small>
            </div>
            <div className="tot-val">{inr(Math.abs(d.netCash))}</div>
          </div>
        </div>

        {d.hasCustomer && (
          <div className="dl-voucher-balance-row">
            <span>Active DL Balance After:</span>
            <b className="mono">{inr(d.balanceAfter)}</b>
          </div>
        )}

        <div className="receipt-words-box">
          <span className="words-prefix" lang="ta">ரூபாய்:</span>
          <span className="words-text">
            {words(d.totalReceived || d.returnAmount) || "Zero Rupees Only"}
          </span>
        </div>

        <div className="receipt-signatures">
          <div className="sig-block">
            <div className="sig-line" />
            <span lang="ta">வாங்குபவர் / செலுத்துபவர்</span>
            <small>Customer Sign</small>
          </div>
          <div className="sig-block right">
            <div className="sig-line" />
            <span lang="ta">வசூலிப்பவர்</span>
            <small>Cashier / Manager</small>
          </div>
        </div>

        <div className="receipt-footer-note">
          Daily Loan Voucher · SKMT Sivagiri · Thank you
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
        <button type="button" className="toast-dismiss-btn" onClick={onClose} title="Dismiss">
          ✕
        </button>
      </div>
    </div>
  );
}

function DeleteDlModal({ target, dlNo, onConfirm, onCancel, busy }) {
  if (!target) return null;
  const isOpen = target.isOpen;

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
            <h3 className="modal-heading">
              {isOpen ? `Remove Issued Loan #${target.sno}?` : `Undo Closing of Loan #${target.sno}?`}
            </h3>
            <p className="modal-subheading">{dlNo} · Row {target.row}</p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy}>
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-meta-grid">
            <div className="modal-meta-cell">
              <span className="mm-label">ISSUE DATE</span>
              <span className="mm-value">{target.issueDate || "—"}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">AMOUNT</span>
              <span className="mm-value mono text-blue">{inr(target.amount)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">INTEREST</span>
              <span className="mm-value mono">{target.interest ? inr(target.interest) : "₹ 0"}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">CLOSED DATE</span>
              <span className="mm-value">{target.closedDate || "Open"}</span>
            </div>
          </div>

          <div className="modal-alert-box">
            <span className="alert-box-icon">⚠️</span>
            <div className="alert-box-text">
              {isOpen ? (
                <>
                  <b>Remove New Loan:</b> Row #{target.sno} will be cleared from <b>DL DETAILS</b> and the matching <b>PAID</b> entry will be removed from <b>Daily Accounts</b>.
                </>
              ) : (
                <>
                  <b>Re-open Closed Loan:</b> Interest, Total & Closed Date will be cleared on Row #{target.sno}, and matching entries will be removed from <b>Daily Accounts</b> and <b>DL Interest</b>.
                </>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer-btns">
          <button type="button" className="btn-modal-cancel" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn-modal-confirm-delete" onClick={onConfirm} disabled={busy}>
            {busy ? (
              <>
                <span className="spinner-inline" />
                <span>Updating Sheets…</span>
              </>
            ) : (
              <span>{isOpen ? "Yes, Remove Row" : "Yes, Undo Closing"}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditDlModal({ target, dlNo, onConfirm, onCancel, busy }) {
  const [form, setForm] = useState({
    issueDate: "",
    amount: "",
    closedDate: "",
    interest: "",
    mode: "Cash",
  });
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!target) return;
    setForm({
      issueDate: dmyToIso(target.issueDate),
      amount: target.amount ? String(target.amount) : "",
      closedDate: target.isOpen ? "" : dmyToIso(target.closedDate),
      interest: !target.isOpen && target.interest ? String(target.interest) : "",
      mode: target.mode || "Cash",
    });
    setErr("");
  }, [target]);

  if (!target) return null;

  const amt = num(form.amount);
  const intr = form.closedDate ? num(form.interest) : 0;
  const total = amt + intr;

  const submit = (e) => {
    e.preventDefault();
    if (!form.issueDate) return setErr("Issue date is required.");
    if (amt <= 0) return setErr("Loan amount must be greater than 0.");
    setErr("");
    onConfirm({
      issueDate: form.issueDate,
      amount: amt,
      closedDate: form.closedDate || "",
      interest: intr,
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
            <h3 className="modal-heading">Edit DL Entry #{target.sno}</h3>
            <p className="modal-subheading">{dlNo} · Row {target.row}</p>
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
                <label className="field-lbl"><span className="field-en">Issue Date</span></label>
                <input
                  type="date"
                  value={form.issueDate}
                  onChange={(e) => setForm((p) => ({ ...p, issueDate: e.target.value }))}
                  className="input-primary"
                />
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Loan Amount</span></label>
                <div className="currency-input-wrap">
                  <span className="currency-prefix">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.amount}
                    onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value.replace(/[^0-9.]/g, "") }))}
                    className="input-currency"
                  />
                </div>
              </div>

              <div className="field-group">
                <label className="field-lbl">
                  <span className="field-en">Closed Date</span>
                  <span className="field-ta" style={{ fontSize: 10 }}>(Blank = OPEN)</span>
                </label>
                <input
                  type="date"
                  value={form.closedDate}
                  onChange={(e) => setForm((p) => ({ ...p, closedDate: e.target.value }))}
                  className="input-primary"
                />
              </div>

              <div className="field-group">
                <label className="field-lbl"><span className="field-en">Interest</span></label>
                <div className="currency-input-wrap">
                  <span className="currency-prefix">₹</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={form.closedDate ? form.interest : ""}
                    disabled={!form.closedDate}
                    placeholder={form.closedDate ? "0" : "Open loan"}
                    onChange={(e) => setForm((p) => ({ ...p, interest: e.target.value.replace(/[^0-9.]/g, "") }))}
                    className="input-currency"
                  />
                </div>
              </div>

              <div className="field-group" style={{ gridColumn: "1 / -1" }}>
                <label className="field-lbl"><span className="field-en">Payment Mode (for Daily Book sync)</span></label>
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
                    🏦 Bank A/C
                  </button>
                </div>
              </div>
            </div>

            <div className="save-total-strip">
              <div>
                <div className="save-total-lbl">
                  {form.closedDate ? "CLOSED TOTAL (AMOUNT + INTEREST)" : "OPEN LOAN AMOUNT"}
                </div>
                <div className="save-total-ta">
                  Status: {form.closedDate ? "CLOSED" : "OPEN"}
                </div>
              </div>
              <div className="save-total-val mono">{inr(total)}</div>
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

function SaveDlConfirmModal({ open, data, onConfirm, onCancel, busy }) {
  if (!open || !data) return null;
  const netLabel =
    data.netCash > 0 ? "NET CASH RECEIVED" : data.netCash < 0 ? "NET CASH PAID OUT" : "NET CASH BALANCED";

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
            <h3 className="modal-heading">Confirm DL Transaction</h3>
            <p className="modal-subheading">
              {data.dlNo} · {data.name}
            </p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-meta-grid">
            <div className="modal-meta-cell">
              <span className="mm-label">TRANSACTION DATE</span>
              <span className="mm-value mono">{dmy(data.date)}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">PAYMENT MODE</span>
              <span className="mm-value">{data.mode === "Cash" ? "💵 Cash" : "🏦 Bank A/C"}</span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">CLOSING LOAN</span>
              <span className="mm-value mono">
                {data.closeSno ? `#${data.closeSno} (Row ${data.closeRow})` : "None"}
              </span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">CLOSING PRINCIPAL</span>
              <span className="mm-value mono text-blue">
                {data.closeAmount > 0 ? inr(data.closeAmount) : "₹ 0"}
              </span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">DL INTEREST</span>
              <span className="mm-value mono text-emerald">
                {data.interest > 0 ? inr(data.interest) : "₹ 0"}
              </span>
            </div>
            <div className="modal-meta-cell">
              <span className="mm-label">RETURN / NEW LOAN</span>
              <span className="mm-value mono text-rose">
                {data.returnAmount > 0 ? `${inr(data.returnAmount)} (#${data.nextSno})` : "₹ 0"}
              </span>
            </div>
            <div className="modal-meta-cell" style={{ gridColumn: "1 / -1" }}>
              <span className="mm-label">ACTIVE DL BALANCE</span>
              <span className="mm-value mono">
                {inr(data.balanceBefore)} → <b className="text-emerald">{inr(data.balanceAfter)}</b>
              </span>
            </div>
          </div>

          <div className="save-total-strip">
            <div>
              <div className="save-total-lbl">{netLabel}</div>
              <div className="save-total-ta" lang="ta">
                {data.netCash >= 0 ? "நிகர வரவு" : "நிகர பற்று"}
              </div>
            </div>
            <div className="save-total-val mono">{inr(Math.abs(data.netCash))}</div>
          </div>

          <div className="save-sheets-box">
            <span className="save-sheets-title">SHEETS TO BE UPDATED:</span>
            <div className="save-sheets-list">
              <span className="save-sheet-pill">DL DETAILS ({data.dlNo})</span>
              <span className="save-sheet-pill">Daily Accounts</span>
              {data.interest > 0 && <span className="save-sheet-pill warn">DL - INTEREST</span>}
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

export default function DailyLoan() {
  const [dlInput, setDlInput] = useState("");
  const [c, setC] = useState(null);
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState("Cash");

  // Close / repayment state
  const [closeEnabled, setCloseEnabled] = useState(true);
  const [selectedRow, setSelectedRow] = useState(null);
  const [closeAmount, setCloseAmount] = useState("");
  const [interest, setInterest] = useState("");

  // Return / new loan state
  const [returnAmount, setReturnAmount] = useState("");

  // UI state
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ t: "", ok: false });
  const [toast, setToast] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(true);
  const [showAllRows, setShowAllRows] = useState(false);
  const [mobileReceiptTab, setMobileReceiptTab] = useState(false);
  const [sessionStats, setSessionStats] = useState(() => getSavedDlSession());

  // Quick directory browser
  const [showDirectory, setShowDirectory] = useState(false);
  const [directory, setDirectory] = useState([]);
  const [dirFilter, setDirFilter] = useState("");
  const [dirLoading, setDirLoading] = useState(false);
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
        if (cancelled || typeof res?.dlIn !== "number") return;
        const next = { in: res.dlIn, out: res.dlOut || 0 };
        setSessionStats(next);
        saveDlSession(next);
      })
      .catch(() => {});
    listDlCustomers()
      .then((res) => {
        if (!cancelled && Array.isArray(res?.list)) setDirectory(res.list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.type === "error" ? 8000 : 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  const applyCustomer = (d) => {
    setC(d);
    setShowAllRows(false);
    if (d.openLoans?.length > 0) {
      const firstOpen = d.openLoans[0];
      setCloseEnabled(true);
      setSelectedRow(firstOpen.row);
      setCloseAmount(firstOpen.amount ? String(firstOpen.amount) : "");
    } else {
      setCloseEnabled(false);
      setSelectedRow(null);
      setCloseAmount("");
    }
    setInterest("");
    setReturnAmount("");
  };

  const load = async (code) => {
    const d = await lookupDlCustomer(code);
    applyCustomer(d);
    return d;
  };

  const search = async (overrideCode) => {
    const code = String(overrideCode ?? dlInput).trim();
    if (!code) {
      showToast("error", "DL Number Required", "Enter a DL number (e.g. 8, 18(2), 46) to search.");
      return;
    }
    setBusy(true);
    setMsg({ t: "", ok: false });
    try {
      const d = await load(code);
      setDlInput(d.dlLabel || code);
      setShowDirectory(false);
    } catch (e) {
      setC(null);
      showToast("error", "DL Account Not Found", e.message || "Could not load DL sheet");
    }
    setBusy(false);
  };

  const toggleDirectory = async () => {
    const next = !showDirectory;
    setShowDirectory(next);
    if (next && directory.length === 0) {
      setDirLoading(true);
      try {
        const res = await listDlCustomers();
        setDirectory(res.list || []);
      } catch (e) {
        showToast("error", "Directory Load Failed", e.message);
      }
      setDirLoading(false);
    }
  };

  const selectOpenLoan = (loan) => {
    setCloseEnabled(true);
    setSelectedRow(loan.row);
    setCloseAmount(loan.amount ? String(loan.amount) : "");
  };

  const activeLoan = c?.openLoans?.find((x) => x.row === selectedRow) || null;
  const closingPrincipal = closeEnabled && activeLoan ? num(closeAmount) : 0;
  const closingInterest = closeEnabled && activeLoan ? num(interest) : 0;
  const totalReceived = closingPrincipal + closingInterest;
  const retAmt = num(returnAmount);
  const netCash = totalReceived - retAmt;
  const balanceAfter = c
    ? Math.max(0, c.activeBalance - (closeEnabled && activeLoan ? activeLoan.amount : 0) + retAmt)
    : 0;

  const save = (e) => {
    e.preventDefault();
    let err = "";
    if (!c) err = "Search and select a DL customer first.";
    else if (!date) err = "Select the transaction date.";
    else if (closeEnabled && !activeLoan) err = "Select an active open loan to close, or turn off Close Loan.";
    else if (!closeEnabled && retAmt <= 0) err = "Enter a Return / New Loan amount or enable Close Loan.";
    else if (closeEnabled && activeLoan && totalReceived <= 0) err = "Closing amount + interest must be greater than 0.";

    if (err) {
      showToast("error", "Validation Failed", err);
      return;
    }

    setConfirmSaveOpen(true);
  };

  const confirmAndSave = async () => {
    setBusy(true);
    try {
      const res = await saveDlTransaction({
        dlNo: c.dlLabel,
        date,
        closeRow: closeEnabled && activeLoan ? activeLoan.row : null,
        closeAmount: closeEnabled && activeLoan ? closingPrincipal : 0,
        interest: closeEnabled && activeLoan ? closingInterest : 0,
        returnAmount: retAmt,
        mode,
      });

      setConfirmSaveOpen(false);
      const savedIn = res.closed?.total ?? totalReceived;
      const savedOut = res.issued?.amount ?? retAmt;
      if (date === today()) {
        setSessionStats((s) => {
          const next = { in: s.in + savedIn, out: s.out + savedOut };
          saveDlSession(next);
          return next;
        });
        getDailySession(today())
          .then((sess) => {
            if (typeof sess?.dlIn === "number") {
              const next = { in: sess.dlIn, out: sess.dlOut || 0 };
              setSessionStats(next);
              saveDlSession(next);
            }
          })
          .catch(() => {});
      }

      await load(c.dlLabel);
      window.scrollTo({ top: 0, behavior: "smooth" });

      const parts = [];
      if (res.closed) parts.push(`Closed #${res.closed.sno} (${inr(res.closed.total)})`);
      if (res.issued) parts.push(`Issued new #${res.issued.sno} (${inr(res.issued.amount)})`);
      const hasWarnings = Boolean(res.warnings?.length);

      showToast(
        hasWarnings ? "warning" : "success",
        hasWarnings ? "DL Saved with Warnings" : "DL Transaction Saved!",
        `${c.dlNo} (${c.name}): ${parts.join(" · ")}. Active DL balance: ${inr(res.activeBalanceAfter)}.`,
        hasWarnings ? res.warnings.join(" • ") : ""
      );
    } catch (er) {
      setConfirmSaveOpen(false);
      showToast("error", "Submission Failed", er.message || "Could not save DL transaction");
    }
    setBusy(false);
  };

  const handleConfirmDelete = async () => {
    if (!c || !deleteTarget) return;
    setBusy(true);
    try {
      const res = await deleteLatestDl(c.dlLabel);
      setDeleteTarget(null);
      const todayStr = dmy(today());
      if (res.action === "removed_issue" && res.entry?.issueDate === todayStr) {
        const amt = num(res.entry.amount);
        setSessionStats((s) => {
          const next = { in: s.in, out: Math.max(0, s.out - amt) };
          saveDlSession(next);
          return next;
        });
      } else if (res.action === "reopened_closed" && res.entry?.closedDate === todayStr) {
        const rec = num(res.entry.total || (num(res.entry.amount) + num(res.entry.interest)));
        setSessionStats((s) => {
          const next = { in: Math.max(0, s.in - rec), out: s.out };
          saveDlSession(next);
          return next;
        });
      }
      getDailySession(today())
        .then((sess) => {
          if (typeof sess?.dlIn === "number") {
            const next = { in: sess.dlIn, out: sess.dlOut || 0 };
            setSessionStats(next);
            saveDlSession(next);
          }
        })
        .catch(() => {});
      await load(c.dlLabel);
      const hasWarnings = Boolean(res.warnings?.length);
      showToast(
        hasWarnings ? "warning" : "success",
        hasWarnings ? "Updated with Warnings" : "DL Sheet Updated",
        res.action === "removed_issue"
          ? `Removed issued row #${res.entry.sno} from ${c.dlNo}.`
          : `Re-opened loan #${res.entry.sno} on ${c.dlNo}.`,
        hasWarnings ? res.warnings.join(" • ") : ""
      );
    } catch (er) {
      showToast("error", "Delete Failed", er.message);
    }
    setBusy(false);
  };

  const handleConfirmEdit = async (payload) => {
    if (!c || !editTarget) return;
    const target = editTarget;
    setBusy(true);
    try {
      const res = await updateDlEntry(c.dlLabel, target.row, payload);
      setEditTarget(null);
      await load(c.dlLabel);
      getDailySession(today())
        .then((sess) => {
          if (typeof sess?.dlIn === "number") {
            const next = { in: sess.dlIn, out: sess.dlOut || 0 };
            setSessionStats(next);
            saveDlSession(next);
          }
        })
        .catch(() => {});
      const hasWarnings = Boolean(res.warnings?.length);
      showToast(
        hasWarnings ? "warning" : "success",
        hasWarnings ? "DL Entry Updated with Warnings" : "DL Entry Updated!",
        `${c.dlNo} row #${target.sno} has been updated.`,
        hasWarnings ? res.warnings.join(" • ") : ""
      );
    } catch (er) {
      showToast("error", "Update Failed", er.message || "Could not update DL entry");
    }
    setBusy(false);
  };

  const dlSuggestions = dlInput.trim()
    ? directory
        .filter((item) => {
          const q = dlInput.toLowerCase().trim();
          return (
            String(item.dlNo).toLowerCase().includes(q) ||
            String(item.key).toLowerCase().includes(q) ||
            String(item.name).toLowerCase().includes(q) ||
            String(item.phone).includes(q)
          );
        })
        .slice(0, 8)
    : [];

  const filteredDir = directory.filter((item) => {
    if (!dirFilter.trim()) return true;
    const q = dirFilter.toLowerCase().trim();
    return (
      String(item.dlNo).toLowerCase().includes(q) ||
      String(item.name).toLowerCase().includes(q) ||
      String(item.phone).includes(q)
    );
  });

  const visibleEntries = c?.entries
    ? showAllRows
      ? c.entries
      : c.entries.slice(-6)
    : [];

  return (
    <div className="page-wrapper">
      <Toast toast={toast} onClose={() => setToast(null)} />

      <DeleteDlModal
        target={deleteTarget}
        dlNo={c?.dlNo || ""}
        onConfirm={handleConfirmDelete}
        onCancel={() => !busy && setDeleteTarget(null)}
        busy={busy}
      />

      <EditDlModal
        target={editTarget}
        dlNo={c?.dlNo || ""}
        onConfirm={handleConfirmEdit}
        onCancel={() => !busy && setEditTarget(null)}
        busy={busy}
      />

      <SaveDlConfirmModal
        open={confirmSaveOpen}
        data={
          c
            ? {
                dlNo: c.dlNo,
                name: c.name,
                date,
                mode,
                closeSno: closeEnabled && activeLoan ? activeLoan.sno : null,
                closeRow: closeEnabled && activeLoan ? activeLoan.row : null,
                closeAmount: closingPrincipal,
                interest: closingInterest,
                returnAmount: retAmt,
                nextSno: c.next?.sno,
                netCash,
                balanceBefore: c.activeBalance,
                balanceAfter,
              }
            : null
        }
        onConfirm={confirmAndSave}
        onCancel={() => !busy && setConfirmSaveOpen(false)}
        busy={busy}
      />

      {/* Session Header */}
      <section className="session-bar dl-session-bar">
        <div className="session-left">
          <div className="session-icon dl-session-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
              <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
            </svg>
          </div>
          <div>
            <div className="session-title">Daily Loan (DL) Portal</div>
            <div className="session-desc">Close loans, enter interest & issue return amounts · Syncs DL Details, Daily Book & DL Interest</div>
          </div>
        </div>

        <div className="dl-session-stats">
          <div className="session-stat-card">
            <div className="session-stat-label">SESSION RECEIVED</div>
            <div className="session-stat-val mono text-emerald-bright">{inr(sessionStats.in)}</div>
          </div>
          <div className="session-stat-card">
            <div className="session-stat-label">SESSION PAID (RETURN)</div>
            <div className="session-stat-val mono">{inr(sessionStats.out)}</div>
          </div>
        </div>
      </section>

      {/* Mobile Switcher */}
      <div className="mobile-view-toggle">
        <button
          type="button"
          className={`toggle-btn ${!mobileReceiptTab ? "active" : ""}`}
          onClick={() => setMobileReceiptTab(false)}
        >
          📝 DL Entry Form
        </button>
        <button
          type="button"
          className={`toggle-btn ${mobileReceiptTab ? "active" : ""}`}
          onClick={() => setMobileReceiptTab(true)}
        >
          🧾 Voucher Preview {(totalReceived > 0 || retAmt > 0) && <span className="badge-dot" />}
        </button>
      </div>

      <div className="main-grid">
        {/* Left Column */}
        <div className={`form-column ${mobileReceiptTab ? "mobile-hidden" : ""}`}>
          {/* Card 01: DL Customer Lookup */}
          <div className="card glass-card">
            <div className="card-header flex-between">
              <div className="card-title-wrap">
                <span className="card-icon-tag dl-tag">01</span>
                <div>
                  <h2 className="card-title">DL Customer Lookup</h2>
                  <p className="card-subtitle" lang="ta">தினசரி கடன் வாடிக்கையாளர் தேடல்</p>
                </div>
              </div>
              <button
                type="button"
                className={`btn-browse-dl ${showDirectory ? "active" : ""}`}
                onClick={toggleDirectory}
              >
                {showDirectory ? "✕ Close List" : "📋 Browse DL List"}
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
                    value={dlInput}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 160)}
                    onChange={(e) => {
                      setDlInput(e.target.value);
                      setC(null);
                      setShowSuggestions(true);
                      setActiveSuggestion(-1);
                    }}
                    placeholder="Search by DL No, Name, or Phone (e.g. 8, 18(2), Vimala)"
                    className="search-input"
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" && dlSuggestions.length > 0) {
                        e.preventDefault();
                        setShowSuggestions(true);
                        setActiveSuggestion((i) => Math.min(i + 1, dlSuggestions.length - 1));
                      } else if (e.key === "ArrowUp" && dlSuggestions.length > 0) {
                        e.preventDefault();
                        setActiveSuggestion((i) => Math.max(i - 1, 0));
                      } else if (e.key === "Escape") {
                        setShowSuggestions(false);
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        if (showSuggestions && activeSuggestion >= 0 && dlSuggestions[activeSuggestion]) {
                          setShowSuggestions(false);
                          search(dlSuggestions[activeSuggestion].key);
                        } else {
                          setShowSuggestions(false);
                          search();
                        }
                      }
                    }}
                  />
                  {dlInput && (
                    <button
                      type="button"
                      className="clear-btn"
                      onClick={() => {
                        setDlInput("");
                        setC(null);
                        setShowSuggestions(false);
                      }}
                    >
                      ✕
                    </button>
                  )}
                </div>
                <button type="button" className="btn-search" onClick={() => { setShowSuggestions(false); search(); }} disabled={busy}>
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

              {showSuggestions && dlSuggestions.length > 0 && !c && (
                <div className="search-suggestions-dropdown" role="listbox">
                  {dlSuggestions.map((item, idx) => (
                    <button
                      key={`${item.key}-${idx}`}
                      type="button"
                      className={`search-suggestion-item ${idx === activeSuggestion ? "active" : ""}`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShowSuggestions(false);
                        search(item.key);
                      }}
                    >
                      <span className="ss-badge dl">{item.dlNo}</span>
                      <div className="ss-main">
                        <span className="ss-name">{item.name || "—"}</span>
                        {item.phone && <span className="ss-meta">{item.phone}</span>}
                      </div>
                      {item.baseAmount > 0 && (
                        <span className="ss-bal mono">{inr(item.baseAmount)}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Quick DL Directory Drawer */}
            {showDirectory && (
              <div className="dl-directory-drawer">
                <div className="dl-dir-top">
                  <input
                    type="text"
                    value={dirFilter}
                    onChange={(e) => setDirFilter(e.target.value)}
                    placeholder="Filter by DL number, name, or phone..."
                    className="dl-dir-filter"
                  />
                  <span className="dl-dir-count">{filteredDir.length} accounts</span>
                </div>
                {dirLoading ? (
                  <div className="dl-dir-loading">Loading DL directory…</div>
                ) : (
                  <div className="dl-dir-grid">
                    {filteredDir.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className={`dl-dir-chip ${c?.dlLabel === item.key ? "selected" : ""}`}
                        onClick={() => search(item.key)}
                      >
                        <span className="dl-dir-no">{item.dlNo}</span>
                        <span className="dl-dir-name">{item.name || "—"}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {msg.t && (
              <div className={`alert-banner ${msg.ok ? "alert-success" : "alert-error"}`} style={{ marginTop: 14 }}>
                <span className="alert-icon">{msg.ok ? "✓" : "⚠"}</span>
                <span>{msg.t}</span>
              </div>
            )}

            {/* Loaded DL Customer Profile */}
            {c && (
              <div className="customer-profile-card">
                <div className="cust-header">
                  <div className="cust-avatar dl-avatar">
                    {(c.name || "D").charAt(0).toUpperCase()}
                  </div>
                  <div className="cust-main-info">
                    <div className="cust-name-row">
                      <span className="cust-name">{c.name}</span>
                      <span className={`cust-status-badge ${(c.openLoans?.length || 0) > 0 ? "active" : "closed"}`}>
                        {(c.openLoans?.length || 0) > 0
                          ? `${c.openLoans.length} OPEN ${c.openLoans.length === 1 ? "LOAN" : "LOANS"}`
                          : "ALL CLOSED"}
                      </span>
                    </div>
                    <div className="cust-sub-row">
                      <span className="hp-pill dl-pill">{c.dlNo}</span>
                      {c.oldDl && <span className="odl-pill">ODL {c.oldDl}</span>}
                      {c.vehicleNo && <span className="vehicle-pill">{c.vehicleNo}</span>}
                    </div>
                  </div>
                </div>

                {/* Sub-account switcher if tab has multiple accounts (like DL-18 & DL-18(2)) */}
                {c.subAccounts?.length > 1 && (
                  <div className="dl-sub-accounts">
                    <span className="sub-acc-lbl">Accounts in this sheet:</span>
                    {c.subAccounts.map((sub) => (
                      <button
                        key={sub.key}
                        type="button"
                        className={`sub-acc-btn ${sub.key === c.dlLabel ? "active" : ""}`}
                        onClick={() => search(sub.key)}
                      >
                        <b>{sub.dlNo}</b> · {sub.name}
                      </button>
                    ))}
                  </div>
                )}

                {/* 4 KPIs */}
                <div className="cust-kpis">
                  <div className="kpi-card highlight-kpi">
                    <span className="kpi-lbl">ACTIVE PRINCIPAL</span>
                    <span className="kpi-val mono alert-val">{inr(c.activeBalance)}</span>
                    <span className="kpi-sub">
                      {c.openLoans?.length || 0} open {(c.openLoans?.length || 0) === 1 ? "entry" : "entries"}
                    </span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-lbl">NEXT ROW / S.NO</span>
                    <span className="kpi-val mono">#{c.next?.sno ?? "—"}</span>
                    <span className="kpi-sub">Sheet row {c.next?.row ?? "—"}</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-lbl">REF / BASE AMT</span>
                    <span className="kpi-val mono">{c.baseAmount ? inr(c.baseAmount) : "—"}</span>
                    <span className="kpi-sub">Card amount</span>
                  </div>
                  <div className="kpi-card">
                    <span className="kpi-lbl">LAST INTEREST</span>
                    <span className="kpi-val mono text-emerald">
                      {c.lastInterest ? inr(c.lastInterest) : "—"}
                    </span>
                    <span className="kpi-sub">{c.entries?.length || 0} total records</span>
                  </div>
                </div>

                {/* Contact & Meta */}
                <div className="cust-contact-grid">
                  {c.address && (
                    <div className="contact-item">
                      <span className="contact-label">📍 ADDRESS:</span>
                      <span className="contact-value">{c.address}</span>
                    </div>
                  )}
                  {c.phones?.length > 0 && (
                    <div className="contact-item">
                      <span className="contact-label">📞 PHONES:</span>
                      <span className="contact-value">
                        {c.phones.map((ph, idx) => (
                          <a key={idx} href={`tel:${ph}`} className="phone-link">
                            {ph}
                          </a>
                        ))}
                      </span>
                    </div>
                  )}
                  {c.reference && (
                    <div className="contact-item">
                      <span className="contact-label">🤝 REFERENCE:</span>
                      <span className="contact-value">{c.reference}</span>
                    </div>
                  )}
                </div>

                {/* DL Transaction History Table */}
                {(c.entries?.length || 0) > 0 && (
                  <div className="cust-history-box">
                    <button
                      type="button"
                      className="history-toggle-btn"
                      onClick={() => setShowHistory(!showHistory)}
                    >
                      <span>DL Transaction History ({c.entries?.length || 0} entries)</span>
                      <span>{showHistory ? "▲ Hide" : "▼ Show"}</span>
                    </button>

                    {showHistory && (
                      <>
                        <div className="history-table-wrap">
                          <table className="modern-table history-table">
                            <thead>
                              <tr>
                                <th style={{ width: "45px" }}>S.No</th>
                                <th>Issue Date</th>
                                <th>Amount</th>
                                <th>Interest</th>
                                <th>Total</th>
                                <th>Closed Date</th>
                                <th>Status</th>
                                <th style={{ width: "85px", textAlign: "center" }}>Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleEntries.map((row, i, arr) => {
                                const isLatest = row.row === c.entries?.[c.entries.length - 1]?.row;
                                const isSelected = closeEnabled && selectedRow === row.row;
                                return (
                                  <tr
                                    key={row.row}
                                    className={`${row.isOpen ? "dl-open-row" : ""} ${isSelected ? "dl-selected-row" : ""}`}
                                    onClick={() => row.isOpen && selectOpenLoan(row)}
                                    style={{ cursor: row.isOpen ? "pointer" : "default" }}
                                    title={row.isOpen ? "Click to select this open loan for closing" : ""}
                                  >
                                    <td><span className="sno-tag">#{row.sno}</span></td>
                                    <td className="mono">{row.issueDate || "—"}</td>
                                    <td className="mono font-semibold">{inr(row.amount)}</td>
                                    <td className="mono">{row.interest ? inr(row.interest) : "—"}</td>
                                    <td className="mono font-semibold">{row.total ? inr(row.total) : "—"}</td>
                                    <td className="mono">{row.closedDate || "—"}</td>
                                    <td>
                                      <span className={`dl-status-pill ${row.isOpen ? "open" : "closed"}`}>
                                        {row.isOpen ? "OPEN" : "CLOSED"}
                                      </span>
                                    </td>
                                    <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                                      <div className="history-actions-cell">
                                        <button
                                          type="button"
                                          className="btn-edit-receipt"
                                          onClick={() => setEditTarget(row)}
                                          disabled={busy}
                                          title={`Edit entry #${row.sno}`}
                                        >
                                          <span>✎ Edit</span>
                                        </button>
                                        {isLatest && (
                                          <button
                                            type="button"
                                            className="btn-delete-receipt"
                                            onClick={() => setDeleteTarget(row)}
                                            disabled={busy}
                                            title={row.isOpen ? "Delete latest issued loan" : "Undo latest closing"}
                                          >
                                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                              <path d="M3 6h18" />
                                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                                              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                            </svg>
                                            <span>{row.isOpen ? "Delete" : "Undo"}</span>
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

                        {(c.entries?.length || 0) > 6 && (
                          <button
                            type="button"
                            className="btn-show-all-rows"
                            onClick={() => setShowAllRows(!showAllRows)}
                          >
                            {showAllRows
                              ? "Show latest 6 rows only"
                              : `Show all ${c.entries?.length || 0} transactions`}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 02: DL Transaction Form */}
          <form className="card glass-card" onSubmit={save} noValidate>
            <div className="card-header">
              <div className="card-title-wrap">
                <span className="card-icon-tag dl-tag">02</span>
                <div>
                  <h2 className="card-title">Daily Loan Transaction</h2>
                  <p className="card-subtitle" lang="ta">கடன் வரவு மற்றும் மறு கடன் பற்று</p>
                </div>
              </div>
            </div>

            <div className="form-sections-grid">
              {/* Date & Mode */}
              <div className="fields-grid-2">
                <Field en="Transaction Date" ta="தேதி">
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="input-primary"
                  />
                </Field>

                <Field en="Payment Mode" ta="CASH / A/C">
                  <div className="mode-toggle-group">
                    <button
                      type="button"
                      className={`mode-btn ${mode === "Cash" ? "active" : ""}`}
                      onClick={() => setMode("Cash")}
                    >
                      <span>💵 Cash</span>
                    </button>
                    <button
                      type="button"
                      className={`mode-btn ${mode === "A/C" ? "active" : ""}`}
                      onClick={() => setMode("A/C")}
                    >
                      <span>🏦 A/C</span>
                    </button>
                  </div>
                </Field>
              </div>

              {/* Section A: Repayment / Close Active Loan */}
              <div className={`dl-section-box ${closeEnabled && activeLoan ? "active-close" : "muted-box"}`}>
                <div className="dl-section-head">
                  <div>
                    <h3 className="dl-section-title">
                      <span>1. Receive Payment & Close Loan</span>
                      <span className="field-ta" lang="ta">அசல் + வட்டி வரவு</span>
                    </h3>
                    <p className="dl-section-desc">
                      {c?.openLoans?.length
                        ? "Close an active DL loan by entering the interest paid by customer"
                        : c
                          ? "This customer currently has no open loans to close"
                          : "Search a DL customer to load open loans"}
                    </p>
                  </div>

                  {c?.openLoans?.length > 0 && (
                    <label className="dl-switch-wrap">
                      <input
                        type="checkbox"
                        checked={closeEnabled}
                        onChange={(e) => setCloseEnabled(e.target.checked)}
                      />
                      <span className="dl-switch-lbl">
                        {closeEnabled ? "Closing Enabled" : "Issue Only"}
                      </span>
                    </label>
                  )}
                </div>

                {c?.openLoans?.length > 0 && closeEnabled && (
                  <>
                    {/* Selector when 1 or multiple open loans exist */}
                    <div className="open-loans-selector">
                      <span className="selector-lbl">Select open loan to close:</span>
                      <div className="open-loans-grid">
                        {c.openLoans.map((loan) => (
                          <button
                            key={loan.row}
                            type="button"
                            className={`open-loan-chip ${selectedRow === loan.row ? "selected" : ""}`}
                            onClick={() => selectOpenLoan(loan)}
                          >
                            <span className="ol-sno">#{loan.sno}</span>
                            <span className="ol-date">{loan.issueDate || "—"}</span>
                            <b className="ol-amt mono">{inr(loan.amount)}</b>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="fields-grid-2" style={{ marginTop: 12 }}>
                      <Field en="Loan Principal (Amount)" ta="அசல் தொகை" badge={`Row ${activeLoan?.row}`}>
                        <div className="currency-input-wrap">
                          <span className="currency-prefix">₹</span>
                          <input
                            type="text"
                            value={closeAmount}
                            onChange={(e) => setCloseAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                            inputMode="decimal"
                            placeholder="0"
                            className="input-currency"
                          />
                        </div>
                      </Field>

                      <Field en="Interest Amount (Manual)" ta="வட்டி (கைமுறை)" badge="Manual Entry">
                        <div className="currency-input-wrap">
                          <span className="currency-prefix">₹</span>
                          <input
                            type="text"
                            value={interest}
                            onChange={(e) => setInterest(e.target.value.replace(/[^0-9.]/g, ""))}
                            inputMode="decimal"
                            placeholder="Enter interest"
                            className="input-currency"
                          />
                        </div>
                        {c.lastInterest > 0 && (
                          <div className="quick-tags-strip" style={{ marginTop: 6 }}>
                            <span className="quick-tag-label">Previous interest:</span>
                            <button
                              type="button"
                              className="suggestion-chip"
                              onClick={() => setInterest(String(c.lastInterest))}
                            >
                              Use {inr(c.lastInterest)}
                            </button>
                          </div>
                        )}
                      </Field>
                    </div>

                    <div className="dl-received-pill">
                      <span>Total Received (Amount + Interest) · Updates Row {activeLoan?.row}</span>
                      <b className="mono">{inr(totalReceived)}</b>
                    </div>
                  </>
                )}
              </div>

              {/* Section B: Return / New Loan Amount */}
              <div className={`dl-section-box ${retAmt > 0 ? "active-return" : ""}`}>
                <div className="dl-section-head">
                  <div>
                    <h3 className="dl-section-title">
                      <span>2. Return / New Loan Amount</span>
                      <span className="field-ta" lang="ta">மறு கடன் / புதிய கடன் பற்று</span>
                    </h3>
                    <p className="dl-section-desc">
                      Optional: If the customer gets another loan amount on the same day (e.g. paid ₹2,200 and gets ₹2,000), enter it below.
                    </p>
                  </div>
                </div>

                <Field
                  en="Return / New Loan Amount"
                  ta="வழங்கும் கடன் தொகை"
                  badge={c?.next ? `Next Row #${c.next.sno}` : undefined}
                  wide
                >
                  <div className="currency-input-wrap">
                    <span className="currency-prefix">₹</span>
                    <input
                      type="text"
                      value={returnAmount}
                      onChange={(e) => setReturnAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                      inputMode="decimal"
                      placeholder="0 (Leave blank if no new loan is given)"
                      className="input-currency"
                    />
                  </div>

                  {c && (
                    <div className="quick-tags-strip" style={{ marginTop: 8 }}>
                      <span className="quick-tag-label">Quick fill:</span>
                      {closeEnabled && closingPrincipal > 0 && (
                        <button
                          type="button"
                          className="suggestion-chip"
                          onClick={() => setReturnAmount(String(closingPrincipal))}
                        >
                          Same as Principal ({inr(closingPrincipal)})
                        </button>
                      )}
                      {c.baseAmount > 0 && (
                        <button
                          type="button"
                          className="suggestion-chip"
                          onClick={() => setReturnAmount(String(c.baseAmount))}
                        >
                          Card Base ({inr(c.baseAmount)})
                        </button>
                      )}
                      {retAmt > 0 && (
                        <button
                          type="button"
                          className="suggestion-chip clear-chip"
                          onClick={() => setReturnAmount("")}
                        >
                          Clear (₹ 0)
                        </button>
                      )}
                    </div>
                  )}
                </Field>

                {c && retAmt > 0 && (
                  <div className="dl-issue-preview-strip">
                    <span>✨ Will add new row <b>S.No #{c.next?.sno ?? "—"}</b> on <b>{dmy(date)}</b> for <b>{inr(retAmt)}</b> (row {c.next?.row ?? "—"})</span>
                  </div>
                )}
              </div>
            </div>

            {/* Grand Net Cash Summary Card */}
            <div className="total-highlight-card dl-summary-card">
              <div className="dl-summary-breakdown">
                <div className="dl-sum-item">
                  <span>Received (Closing + Interest)</span>
                  <b className="mono text-emerald-bright">+{inr(totalReceived)}</b>
                </div>
                <div className="dl-sum-item">
                  <span>Paid Out (Return / New Loan)</span>
                  <b className="mono text-rose-bright">-{inr(retAmt)}</b>
                </div>
              </div>

              <div className="total-top-row" style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,0.12)" }}>
                <div className="total-left-label">
                  <span className="tot-main-lbl">
                    {netCash > 0 ? "Net Cash Received" : netCash < 0 ? "Net Cash Paid Out" : "Net Cash Balanced"}
                  </span>
                  <span className="tot-ta-lbl" lang="ta">
                    {netCash >= 0 ? "நிகர வரவு" : "நிகர பற்று"}
                  </span>
                </div>
                <div className="total-big-figure mono">{inr(Math.abs(netCash))}</div>
              </div>

              {c && (
                <div className="total-sub-meta">
                  <span>Active DL Before: <b>{inr(c.activeBalance)}</b></span>
                  <span>→</span>
                  <span>Active DL After: <b className="highlight-balance">{inr(balanceAfter)}</b></span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="form-action-bar">
              <button type="submit" className="btn-primary-action" disabled={busy}>
                {busy ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Synchronizing DL Sheets…</span>
                  </>
                ) : (
                  <span>💾 Save DL Transaction</span>
                )}
              </button>
              <button type="button" className="btn-secondary-action" onClick={() => window.print()}>
                <span>🖨 Print Voucher</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Live DL Voucher Preview */}
        <aside className={`receipt-column ${!mobileReceiptTab ? "mobile-hidden-receipt" : ""}`}>
          <div className="sticky-wrapper">
            <div className="receipt-column-header">
              <div className="r-col-title">
                <span>🧾 DL Voucher Preview</span>
                <span className="live-preview-pill">Live Preview</span>
              </div>
              <button type="button" className="btn-print-mini" onClick={() => window.print()}>
                🖨 Print
              </button>
            </div>

            <DlVoucher
              d={{
                hasCustomer: !!c,
                dlNo: c?.dlNo || (dlInput ? `DL-${dlInput}` : ""),
                date,
                mode,
                name: c?.name,
                address: c?.address,
                reference: c?.reference,
                closeSno: activeLoan?.sno,
                nextSno: c?.next?.sno,
                closeAmount: closingPrincipal,
                interest: closingInterest,
                totalReceived,
                returnAmount: retAmt,
                netCash,
                balanceAfter,
              }}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
