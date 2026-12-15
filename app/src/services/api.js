const DEFAULT_BASE =
  typeof window !== "undefined" && window.location?.hostname
    ? `${window.location.protocol}//${window.location.hostname}:4000`
    : "http://localhost:4000";
const BASE = import.meta.env.VITE_API_URL || DEFAULT_BASE;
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
    throw new Error("Cannot reach the backend. Is the backend server (`npm run dev`) running on port 4000?");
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
    if (r.status === 404 && (path.startsWith("/api/latefees") || path.startsWith("/api/dl"))) {
      throw new Error(
        d.error ||
          "Backend endpoint not found (404). Please restart your backend server (`npm run dev`) in your terminal to apply the new routes."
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
export const lookupCustomer = (hp) => call(`/api/customers/${encodeURIComponent(hp)}`);
export const savePayment = (entry) => post("/api/payments", entry);
export const getDaily = (iso) => call(`/api/daily/${iso}`);
export const getDailySession = (iso) => call(`/api/daily/${iso}/session`);
export const addDaily = (entry) => post("/api/daily", entry);
export const setBag = (entry) => post("/api/daily/bag", entry);
export const getMonthly = (ym) => call(`/api/monthly/${ym}`);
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

export const deletePayment = (hp, rno) => call(`/api/payments/${encodeURIComponent(hp)}/${encodeURIComponent(rno)}`, { method: "DELETE" });
export const updatePayment = (hp, row, body) =>
  call(`/api/payments/${encodeURIComponent(hp)}/${row}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
