import { useEffect, useState, useRef } from "react";
import {
  getAuditSnapshot,
  revokeSession,
  revokeOtherSessions,
  downloadFullBackup,
  previewBackup,
  importBackup,
} from "../services/api.js";

const fmtTime = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
};

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error("Could not read the selected ZIP file."));
    reader.readAsDataURL(file);
  });
}

function RestoreConfirmModal({ open, count, total, onConfirm, onCancel, busy }) {
  if (!open) return null;
  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Restore {count} Workbook(s) from Backup?</h3>
            <p className="modal-subheading">{count} of {total} sheets selected</p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy}>
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-alert-box" style={{ marginTop: 0 }}>
            <span className="alert-box-icon">⚠️</span>
            <div className="alert-box-text">
              <b>Overwrite Warning:</b> Restoring will clear and replace the tabs inside the selected Google Sheets with the data from your backup ZIP. Make sure you have exported a fresh backup first if needed.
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
                <span>Restoring Sheets…</span>
              </>
            ) : (
              <span>Yes, Restore Selected</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Settings() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState({ t: "", ok: true });

  // Audit filter
  const [logFilter, setLogFilter] = useState("ALL");
  const [logSearch, setLogSearch] = useState("");
  const [showAllLogs, setShowAllLogs] = useState(false);

  // Backup export / import state
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [zipBase64, setZipBase64] = useState("");
  const [zipName, setZipName] = useState("");
  const [preview, setPreview] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const fileRef = useRef(null);

  const loadAudit = async () => {
    try {
      const res = await getAuditSnapshot();
      setData(res);
      setErr("");
    } catch (e) {
      setErr(e.message);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const handleExport = async () => {
    setExporting(true);
    setMsg({ t: "", ok: true });
    try {
      const res = await downloadFullBackup();
      const mb = (res.size / (1024 * 1024)).toFixed(2);
      setMsg({ t: `Full backup downloaded: ${res.filename} (${mb} MB)`, ok: true });
      await loadAudit();
    } catch (e) {
      setMsg({ t: e.message || "Backup export failed", ok: false });
    }
    setExporting(false);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg({ t: "", ok: true });
    try {
      const b64 = await fileToBase64(file);
      const res = await previewBackup(b64);
      setZipBase64(b64);
      setZipName(file.name);
      setPreview(res);
      setSelectedIds((res.workbooks || []).map((w) => w.spreadsheetId));
    } catch (er) {
      setPreview(null);
      setZipBase64("");
      if (fileRef.current) fileRef.current.value = "";
      setMsg({ t: er.message || "Could not read backup ZIP", ok: false });
    }
  };

  const toggleWorkbook = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmRestore = async () => {
    if (!zipBase64 || selectedIds.length === 0) return;
    setImporting(true);
    try {
      const res = await importBackup(zipBase64, selectedIds);
      setConfirmRestoreOpen(false);
      setPreview(null);
      setZipBase64("");
      setZipName("");
      if (fileRef.current) fileRef.current.value = "";
      const warnText = res.warnings?.length ? ` (${res.warnings.length} warning(s): ${res.warnings.join("; ")})` : "";
      setMsg({
        t: `Restored ${res.restoredCount} of ${res.totalSelected} workbook(s) from backup.${warnText}`,
        ok: !res.warnings?.length,
      });
      await loadAudit();
    } catch (er) {
      setConfirmRestoreOpen(false);
      setMsg({ t: er.message || "Restore failed", ok: false });
    }
    setImporting(false);
  };

  const handleRevoke = async (id) => {
    try {
      await revokeSession(id);
      setMsg({ t: "Device session signed out.", ok: true });
      await loadAudit();
    } catch (e) {
      setMsg({ t: e.message, ok: false });
    }
  };

  const handleRevokeOthers = async () => {
    try {
      const res = await revokeOtherSessions();
      setMsg({ t: `Signed out ${res.revokedCount} other active device(s).`, ok: true });
      await loadAudit();
    } catch (e) {
      setMsg({ t: e.message, ok: false });
    }
  };

  const logs = (data?.logs || []).filter((l) => {
    if (logFilter === "AUTH" && !["LOGIN", "LOGIN_FAILED", "LOGOUT", "PASSWORD_RESET", "SESSION_REVOKED", "REVOKE_OTHER_SESSIONS"].includes(l.action)) {
      return false;
    }
    if (logFilter === "TX" && !String(l.action || "").startsWith("HP_") && !String(l.action || "").startsWith("DL_") && !String(l.action || "").startsWith("DAILY_") && !String(l.action || "").startsWith("MONTHLY_")) {
      return false;
    }
    if (logFilter === "BACKUP" && !String(l.action || "").startsWith("BACKUP_")) {
      return false;
    }
    if (logSearch.trim()) {
      const q = logSearch.toLowerCase().trim();
      return (
        String(l.action).toLowerCase().includes(q) ||
        String(l.details).toLowerCase().includes(q) ||
        String(l.device).toLowerCase().includes(q) ||
        String(l.ip).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeCount = data?.activeCount || 0;
  const otherActiveCount = (data?.sessions || []).filter((s) => s.active && !s.isCurrent).length;

  return (
    <div className="page-wrapper">
      <RestoreConfirmModal
        open={confirmRestoreOpen}
        count={selectedIds.length}
        total={preview?.workbooks?.length || 0}
        onConfirm={handleConfirmRestore}
        onCancel={() => !importing && setConfirmRestoreOpen(false)}
        busy={importing}
      />

      {/* Session Header */}
      <section className="session-bar">
        <div className="session-left">
          <div className="session-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </div>
          <div>
            <div className="session-title">Settings, Security &amp; Backup</div>
            <div className="session-desc">
              Logged-in devices, audit activity logs, and full Google Sheets ZIP backup &amp; restore
            </div>
          </div>
        </div>

        <div className="session-stat-card">
          <div className="session-stat-label">ACTIVE DEVICES</div>
          <div className="session-stat-val mono text-emerald-bright">{activeCount}</div>
        </div>
      </section>

      {msg.t && (
        <div className={`alert-banner ${msg.ok ? "alert-success" : "alert-error"}`} style={{ marginBottom: 18 }}>
          <span className="alert-icon">{msg.ok ? "✓" : "⚠"}</span>
          <span>{msg.t}</span>
        </div>
      )}

      {err && (
        <div className="alert-banner alert-error" style={{ marginBottom: 18 }}>
          <span className="alert-icon">⚠</span>
          <span>{err}</span>
        </div>
      )}

      {/* 4 KPI Cards */}
      {!loading && data && (
        <div className="settings-kpi-grid">
          <div className="kpi-metric-card border-emerald">
            <div className="metric-header">
              <span className="metric-icon">💻</span>
              <span className="metric-tag">ONLINE SESSIONS</span>
            </div>
            <div className="metric-label">LOGGED-IN DEVICES</div>
            <div className="metric-val mono text-emerald">{activeCount}</div>
            <div className="metric-sub">{data.totalSessions} total session(s) recorded</div>
          </div>

          <div className="kpi-metric-card border-blue">
            <div className="metric-header">
              <span className="metric-icon">📋</span>
              <span className="metric-tag">ACTIVITY</span>
            </div>
            <div className="metric-label">AUDIT LOG EVENTS</div>
            <div className="metric-val mono text-blue">{data.totalLogs}</div>
            <div className="metric-sub">Logins, edits, deletes &amp; backups</div>
          </div>

          <div className="kpi-metric-card border-violet">
            <div className="metric-header">
              <span className="metric-icon">🔐</span>
              <span className="metric-tag">LAST SIGN IN</span>
            </div>
            <div className="metric-label">RECENT LOGIN</div>
            <div className="metric-val" style={{ fontSize: 15 }}>
              {data.lastLogin ? fmtTime(data.lastLogin.timestamp) : "—"}
            </div>
            <div className="metric-sub">{data.lastLogin?.device || "No login recorded"}</div>
          </div>

          <div className="kpi-metric-card border-amber">
            <div className="metric-header">
              <span className="metric-icon">📦</span>
              <span className="metric-tag">BACKUP STATUS</span>
            </div>
            <div className="metric-label">LAST BACKUP</div>
            <div className="metric-val" style={{ fontSize: 15 }}>
              {data.lastBackup ? fmtTime(data.lastBackup.timestamp) : "Never"}
            </div>
            <div className="metric-sub">{data.lastBackup?.details || "Export a ZIP backup below"}</div>
          </div>
        </div>
      )}

      {/* Full Backup & Restore Card */}
      <div className="card glass-card ledger-card">
        <div className="card-header flex-between">
          <div>
            <h2 className="card-title">Full Google Sheets Backup &amp; Restore (.zip)</h2>
            <p className="card-subtitle">
              Exports every HP sheet, DL sheet, Daily Accounts, Monthly Accounts, Monthly Asal &amp; Vatti, DL Interest, and Late Fees workbook into one ZIP archive (Excel .xlsx + restore JSON)
            </p>
          </div>
        </div>

        <div className="backup-actions-row">
          <button
            type="button"
            className="btn-primary-action"
            onClick={handleExport}
            disabled={exporting || importing}
          >
            {exporting ? (
              <>
                <span className="spinner-inline" />
                <span>Exporting All Sheets to ZIP…</span>
              </>
            ) : (
              <span>⬇ Export Full Backup (.zip)</span>
            )}
          </button>

          <label className="btn-secondary-action backup-upload-btn">
            <span>⬆ Import / Restore Backup (.zip)</span>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              onChange={handleFileChange}
              disabled={exporting || importing}
              style={{ display: "none" }}
            />
          </label>
        </div>

        {/* Backup Import Preview */}
        {preview && (
          <div className="backup-preview-box">
            <div className="flex-between" style={{ marginBottom: 10 }}>
              <div>
                <div className="font-bold" style={{ fontSize: 14 }}>
                  Backup Preview: {zipName}
                </div>
                <div className="card-subtitle">
                  Exported: {fmtTime(preview.exportedAt)} · {preview.workbooks.length} workbook(s) found
                </div>
              </div>
              <div className="quick-date-chips">
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setSelectedIds(preview.workbooks.map((w) => w.spreadsheetId))}
                >
                  Select All
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => setSelectedIds([])}
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="backup-wb-list">
              {preview.workbooks.map((w) => {
                const checked = selectedIds.includes(w.spreadsheetId);
                return (
                  <label key={w.spreadsheetId} className={`backup-wb-item ${checked ? "selected" : ""}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleWorkbook(w.spreadsheetId)}
                    />
                    <div className="backup-wb-meta">
                      <span className="backup-wb-name">{w.name}</span>
                      <span className="backup-wb-sub">{String(w.category || "Workbook").replace(/_/g, " ")} · {w.tabCount} tab(s)</span>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="form-action-bar" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="btn-primary-action"
                disabled={selectedIds.length === 0 || importing}
                onClick={() => setConfirmRestoreOpen(true)}
              >
                Restore {selectedIds.length} Selected Workbook(s)
              </button>
              <button
                type="button"
                className="btn-secondary-action"
                onClick={() => {
                  setPreview(null);
                  setZipBase64("");
                  setZipName("");
                  if (fileRef.current) fileRef.current.value = "";
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Logged-in Devices Card */}
      <div className="card glass-card ledger-card">
        <div className="card-header flex-between">
          <div>
            <h2 className="card-title">Logged-in Devices &amp; Sessions</h2>
            <p className="card-subtitle">
              {activeCount} active device(s) currently signed in
            </p>
          </div>
          {otherActiveCount > 0 && (
            <button
              type="button"
              className="btn-delete-receipt"
              onClick={handleRevokeOthers}
            >
              Sign Out All Other Devices ({otherActiveCount})
            </button>
          )}
        </div>

        <div className="modern-table-wrapper">
          <table className="modern-table">
            <thead>
              <tr>
                <th>Device / Browser</th>
                <th>IP Address</th>
                <th>Signed In</th>
                <th>Last Active</th>
                <th>Status</th>
                <th style={{ textAlign: "center" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {(data?.sessions || []).length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "24px 0", color: "var(--text-muted)" }}>
                    No device sessions recorded yet.
                  </td>
                </tr>
              ) : (
                data.sessions.map((s) => (
                  <tr key={s.id} className="data-row">
                    <td>
                      <div className="font-semibold">
                        {s.device}
                        {s.isCurrent && <span className="hp-pill" style={{ marginLeft: 8 }}>This Device</span>}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.loginId}</div>
                    </td>
                    <td className="mono">{s.ip || "—"}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{fmtTime(s.loginAt)}</td>
                    <td className="mono" style={{ fontSize: 12 }}>{fmtTime(s.lastActiveAt)}</td>
                    <td>
                      <span className={`dl-status-pill ${s.active ? "open" : "closed"}`}>
                        {s.active ? "ACTIVE" : s.revoked ? "REVOKED" : "EXPIRED"}
                      </span>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      {s.active && !s.isCurrent ? (
                        <button
                          type="button"
                          className="btn-delete-receipt"
                          onClick={() => handleRevoke(s.id)}
                        >
                          Revoke
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Logs Card */}
      <div className="card glass-card ledger-card">
        <div className="card-header flex-between">
          <div>
            <h2 className="card-title">Audit Logs</h2>
            <p className="card-subtitle">Security, transaction, and backup history across all devices</p>
          </div>
          <div className="table-header-actions">
            <div className="quick-date-chips">
              {[
                { id: "ALL", label: "All" },
                { id: "AUTH", label: "Auth" },
                { id: "TX", label: "Entries" },
                { id: "BACKUP", label: "Backup" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`chip-btn ${logFilter === f.id ? "active" : ""}`}
                  onClick={() => setLogFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="table-search-input-wrap">
              <input
                type="text"
                placeholder="Search logs, IP, device..."
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                className="table-filter-input"
              />
              {logSearch && (
                <button type="button" className="clear-search-btn" onClick={() => setLogSearch("")}>
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="modern-table-wrapper">
          <table className="modern-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Device &amp; IP</th>
                <th>Details</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: "24px 0", color: "var(--text-muted)" }}>
                    No audit log entries match your filter.
                  </td>
                </tr>
              ) : (
                (showAllLogs ? logs : logs.slice(0, 5)).map((l) => (
                  <tr key={l.id} className="data-row">
                    <td className="mono" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{fmtTime(l.timestamp)}</td>
                    <td><span className="rno-badge mono">{l.action}</span></td>
                    <td>
                      <div style={{ fontSize: 12.5, fontWeight: 600 }}>{l.device}</div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>{l.ip}</div>
                    </td>
                    <td style={{ fontSize: 13 }}>{l.details || "—"}</td>
                    <td>
                      <span className={`dl-status-pill ${l.status === "success" ? "open" : "closed"}`}>
                        {String(l.status || "success").toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {logs.length > 5 && (
          <button
            type="button"
            className="btn-show-all-rows"
            style={{ marginTop: 12 }}
            onClick={() => setShowAllLogs(!showAllLogs)}
          >
            {showAllLogs ? "Show recent 5 logs only" : `Show all ${logs.length} logs`}
          </button>
        )}
      </div>
    </div>
  );
}
