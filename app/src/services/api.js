const DEFAULT_BASE =
  typeof window !== "undefined" && window.location?.hostname
    ? `${window.location.protocol}//${window.location.hostname}:4000`
    : "http://localhost:4000";
const BASE = (import.meta.env.VITE_API_URL || DEFAULT_BASE).replace(/\/+$/, "");
const TOKEN_KEY = "skmt-auth-token";

let unauthorizedHandler = null;
export function onUnauthorized(cb) {
  unauthorizedHandler = cb;
}

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token, rememberMe = false) {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) {
      (rememberMe ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
    }
  } catch {}
}

export function clearAuthToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {}
}

async function call(path, opts = {}) {
  const token = getAuthToken();
  const headers = {
    ...(opts.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  let r;
  try {
    r = await fetch(BASE + path, { ...opts, headers });
  } catch {
    throw new Error("Cannot reach the server. Please check your connection or backend service.");
  }

  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (
      r.status === 401 &&
      !path.startsWith("/api/auth/login") &&
      !path.startsWith("/api/auth/reset-password") &&
      !path.startsWith("/api/auth/forgot-password")
    ) {
      clearAuthToken();
      if (unauthorizedHandler) unauthorizedHandler(d.error || "Session expired. Please sign in again.");
    }
    if (r.status === 404 && !d.error) {
      throw new Error(
        "Requested endpoint not found (404). Please ensure the backend server is up to date."
      );
    }
    throw new Error(d.error || `Request failed with status ${r.status}`);
  }
  return d;
}

const post = (path, body) =>
  call(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/* ---------- Auth API ---------- */
export const getAuthStatus = () => call("/api/auth/status");
export const getMe = () => call("/api/auth/me");
export const loginUser = (body) => post("/api/auth/login", body);
export const logoutUser = () => post("/api/auth/logout", {});
export const forgotPassword = (loginId) => post("/api/auth/forgot-password", { loginId });
export const resetPassword = (body) => post("/api/auth/reset-password", body);

/* ---------- App API ---------- */
export const listHpCustomers = () => call("/api/customers");
export const lookupCustomer = (hp) => call(`/api/customers/${encodeURIComponent(hp)}`);
export const savePayment = (entry) => post("/api/payments", entry);
export const getDaily = (iso) => call(`/api/daily/${iso}`);
export const getDailySession = (iso) => call(`/api/daily/${iso}/session`);
export const getDailySuggestions = (iso) => call(`/api/daily/${iso}/suggestions`);
export const addDaily = (entry) => post("/api/daily", entry);
export const setBag = (entry) => post("/api/daily/bag", entry);
export const getMonthly = (ym) => call(`/api/monthly/${ym}`);
export const addMonthlyEntry = (entry) => post("/api/monthly/entry", entry);
export const updateMonthlyEntry = (entry) =>
  call("/api/monthly/entry", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
export const deleteMonthlyEntry = (entry) =>
  call("/api/monthly/entry", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
export const getLateFees = (ym) => call(`/api/latefees/${ym}`);

export const listDlCustomers = () => call("/api/dl");
export const lookupDlCustomer = (dl) => call(`/api/dl/${encodeURIComponent(dl)}`);
export const saveDlTransaction = (entry) => post("/api/dl/transactions", entry);
export const deleteLatestDl = (dl) => call(`/api/dl/${encodeURIComponent(dl)}/latest`, { method: "DELETE" });
export const updateDlEntry = (dl, row, body) =>
  call(`/api/dl/${encodeURIComponent(dl)}/${row}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/* ---------- Settings: Audit & Backup API ---------- */
export const getAuditSnapshot = () => call("/api/settings/audit");
export const revokeSession = (id) => post(`/api/settings/sessions/${encodeURIComponent(id)}/revoke`, {});
export const revokeOtherSessions = () => post("/api/settings/sessions/revoke-others", {});
export const previewBackup = (zipBase64) => post("/api/settings/backup/preview", { zipBase64 });
export const importBackup = (zipBase64, spreadsheetIds) =>
  post("/api/settings/backup/import", { zipBase64, spreadsheetIds });

export async function downloadFullBackup() {
  const token = getAuthToken();
  let r;
  try {
    r = await fetch(`${BASE}/api/settings/backup/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new Error("Cannot reach the server. Please check your connection or backend service.");
  }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) {
      clearAuthToken();
      if (unauthorizedHandler) unauthorizedHandler(d.error || "Session expired. Please sign in again.");
    }
    throw new Error(d.error || `Backup failed with status ${r.status}`);
  }
  const blob = await r.blob();
  const cd = r.headers.get("Content-Disposition") || "";
  const match = cd.match(/filename="?([^"]+)"?/i);
  const filename = r.headers.get("X-Backup-Filename") || (match ? match[1] : `skmt-backup-${Date.now()}.zip`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return { filename, size: blob.size };
}

export const deletePayment = (hp, rno) => call(`/api/payments/${encodeURIComponent(hp)}/${encodeURIComponent(rno)}`, { method: "DELETE" });
export const updatePayment = (hp, row, body) =>
  call(`/api/payments/${encodeURIComponent(hp)}/${row}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
