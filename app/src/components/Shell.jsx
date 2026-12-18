import { useState, useEffect } from "react";
import HirePurchase from "../pages/HirePurchase.jsx";
import DailyLoan from "../pages/DailyLoan.jsx";
import DailyBook from "../pages/DailyBook.jsx";
import Monthly from "../pages/Monthly.jsx";
import LateFees from "../pages/LateFees.jsx";
import Settings from "../pages/Settings.jsx";
import Login from "../pages/Login.jsx";
import { getAuthStatus, logoutUser, clearAuthToken, onUnauthorized } from "../services/api.js";

const TABS = [
  {
    id: "pay",
    path: "/hp",
    label: "Hire Purchase",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <line x1="2" y1="10" x2="22" y2="10" />
      </svg>
    ),
  },
  {
    id: "dl",
    path: "/dl",
    label: "Daily Loan",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
        <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
      </svg>
    ),
  },
  {
    id: "daily",
    path: "/daily",
    label: "Daily Accounts",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    ),
  },
  {
    id: "monthly",
    path: "/monthly",
    label: "Monthly",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="18" y1="20" x2="18" y2="10" />
        <line x1="12" y1="20" x2="12" y2="4" />
        <line x1="6" y1="20" x2="6" y2="14" />
      </svg>
    ),
  },
  {
    id: "latefees",
    path: "/latefees",
    label: "Late Fees",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
    ),
  },
  {
    id: "settings",
    path: "/settings",
    label: "Settings",
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    ),
  },
];

function tabFromPath(pathname) {
  if (pathname === "/payments") return "pay";
  const hit = TABS.find((t) => t.path === pathname);
  return hit ? hit.id : "pay";
}

function shortUser(loginId) {
  const s = String(loginId || "User");
  return s.includes("@") ? s.split("@")[0] : s;
}

function LogoutConfirmModal({ open, displayName, loginId, onConfirm, onCancel, busy }) {
  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={() => !busy && onCancel()}>
      <div className="modal-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top">
          <div className="modal-icon-wrap">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="modal-heading">Sign Out of SKMT Finance?</h3>
            <p className="modal-subheading">
              Signed in as {displayName} ({loginId})
            </p>
          </div>
          <button type="button" className="modal-close-x" onClick={onCancel} disabled={busy} title="Close">
            ✕
          </button>
        </div>

        <div className="modal-body-content">
          <div className="modal-alert-box" style={{ marginTop: 0 }}>
            <span className="alert-box-icon">🔒</span>
            <div className="alert-box-text">
              You will be signed out of this device and will need your Login ID and Password to sign back in.
            </div>
          </div>
        </div>

        <div className="modal-footer-btns">
          <button type="button" className="btn-modal-cancel" onClick={onCancel} disabled={busy}>
            Stay Signed In
          </button>
          <button type="button" className="btn-modal-confirm-delete" onClick={onConfirm} disabled={busy}>
            {busy ? (
              <>
                <span className="spinner-inline" />
                <span>Signing Out…</span>
              </>
            ) : (
              <span>Yes, Logout</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Shell() {
  const [tab, setTab] = useState(() => tabFromPath(window.location.pathname));
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [authState, setAuthState] = useState({
    checking: true,
    authenticated: false,
    configured: true,
    user: null,
    message: "",
  });

  useEffect(() => {
    const handlePopState = () => {
      const hit = TABS.find((t) => window.location.pathname.startsWith(t.path));
      if (hit) setTab(hit.id);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    onUnauthorized((reason) => {
      setAuthState((s) => ({
        ...s,
        checking: false,
        authenticated: false,
        user: null,
        message: reason || "Session expired. Please sign in again.",
      }));
      if (window.location.pathname !== "/login") {
        window.history.replaceState(null, "", "/login");
      }
    });

    getAuthStatus()
      .then((res) => {
        setAuthState({
          checking: false,
          authenticated: Boolean(res.authenticated),
          configured: res.configured !== false,
          user: res.user || null,
          message: "",
        });
        if (!res.authenticated) {
          window.history.replaceState(null, "", "/login");
        } else if (window.location.pathname === "/login" || window.location.pathname === "/") {
          const t = TABS.find((x) => x.id === tab) || TABS[0];
          window.history.replaceState(null, "", t.path);
        }
      })
      .catch(() => {
        setAuthState({
          checking: false,
          authenticated: false,
          configured: true,
          user: null,
          message: "",
        });
      });
  }, []);

  const navigateTab = (id) => {
    setTab(id);
    const target = TABS.find((t) => t.id === id);
    if (target && window.location.pathname !== target.path) {
      window.history.pushState(null, "", target.path);
    }
  };

  const handleLoginSuccess = (user) => {
    setAuthState({
      checking: false,
      authenticated: true,
      configured: true,
      user,
      message: "",
    });
    const t = TABS.find((x) => x.id === tab) || TABS[0];
    window.history.replaceState(null, "", t.path);
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logoutUser();
    } catch {}
    clearAuthToken();
    setLoggingOut(false);
    setLogoutOpen(false);
    setAuthState((s) => ({
      ...s,
      authenticated: false,
      user: null,
      message: "",
    }));
    window.history.replaceState(null, "", "/login");
  };

  if (authState.checking) {
    return (
      <div className="auth-loading-screen">
        <img src="/skmt-logo.png" alt="SKMT Logo" className="official-logo-badge auth-logo-badge" />
        <div className="spinner-large" style={{ marginTop: 18 }} />
        <p>Verifying secure session…</p>
      </div>
    );
  }

  if (!authState.authenticated) {
    return (
      <Login
        configured={authState.configured}
        initialMessage={authState.message}
        onSuccess={handleLoginSuccess}
      />
    );
  }

  const displayName = authState.user?.name || shortUser(authState.user?.loginId);

  return (
    <div className="layout">
      <LogoutConfirmModal
        open={logoutOpen}
        displayName={displayName}
        loginId={authState.user?.loginId || ""}
        onConfirm={handleLogout}
        onCancel={() => !loggingOut && setLogoutOpen(false)}
        busy={loggingOut}
      />

      {/* Modern, Clean Top Navigation Bar */}
      <header className="navbar">
        <div className="nav-container">
          <div className="brand">
            <img src="/skmt-logo.png" alt="SKMT Logo" className="official-logo-badge nav-logo-badge" />
            <div className="brand-info">
              <div className="brand-title">
                <span>SKMT FINANCE</span>
              </div>
              <div className="brand-sub">Finance &amp; Loan Portal</div>
            </div>
          </div>

          <nav className="desktop-nav" aria-label="Main Navigation">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`nav-tab-btn ${tab === t.id ? "active" : ""}`}
                onClick={() => navigateTab(t.id)}
              >
                <span className="tab-icon">{t.icon}</span>
                <span className="tab-main-label">{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="nav-actions-right">
            <div className="user-session-pill" title={`Signed in as ${authState.user?.loginId}`}>
              <span className="user-avatar-dot">
                {displayName.charAt(0).toUpperCase()}
              </span>
              <span className="user-name-txt">{displayName}</span>
              <button
                type="button"
                className="btn-logout-nav"
                onClick={() => setLogoutOpen(true)}
                title="Sign Out"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="main-content">
        {tab === "pay" && <HirePurchase />}
        {tab === "dl" && <DailyLoan />}
        {tab === "daily" && <DailyBook />}
        {tab === "monthly" && <Monthly />}
        {tab === "latefees" && <LateFees />}
        {tab === "settings" && <Settings />}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`mobile-tab-btn ${tab === t.id ? "active" : ""}`}
            onClick={() => navigateTab(t.id)}
          >
            <span className="mobile-tab-icon">{t.icon}</span>
            <span className="mobile-tab-label">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
