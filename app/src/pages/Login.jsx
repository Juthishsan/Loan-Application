import { useState, useEffect } from "react";
import { loginUser, forgotPassword, resetPassword, setAuthToken } from "../services/api.js";

const LOGIN_ID_RE = /^[A-Za-z0-9._@-]{3,64}$/;

function validateLoginId(val) {
  const v = val.trim();
  if (!v) return "Login ID is required.";
  if (v.length < 3) return "Login ID must be at least 3 characters.";
  if (v.length > 64) return "Login ID cannot exceed 64 characters.";
  if (!LOGIN_ID_RE.test(v)) return "Use letters, numbers, or . _ @ - only (no spaces).";
  return "";
}

function validateLoginPassword(val) {
  if (!val) return "Password is required.";
  if (val.length < 4) return "Password must be at least 4 characters.";
  return "";
}

function validateResetCode(val) {
  const v = val.trim();
  if (!v) return "Verification code or Recovery Key is required.";
  if (v.length < 4) return "Enter at least 4 characters (e.g. 6-digit OTP).";
  return "";
}

function validateNewPassword(val) {
  if (!val) return "New password is required.";
  if (val.length < 6) return "Must be at least 6 characters.";
  if (/\s/.test(val)) return "Cannot contain spaces.";
  if (!/[A-Za-z]/.test(val)) return "Include at least one letter (A-Z).";
  if (!/\d/.test(val)) return "Include at least one number (0-9).";
  return "";
}

function passwordStrength(pw) {
  if (!pw) return { score: 0, label: "", cls: "" };
  let score = 0;
  if (pw.length >= 6) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 1, label: "Weak", cls: "weak" };
  if (score === 2) return { score: 2, label: "Fair", cls: "fair" };
  if (score === 3) return { score: 3, label: "Good", cls: "good" };
  return { score: 4, label: "Strong", cls: "strong" };
}

function EyeIcon({ open }) {
  return open ? (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  ) : (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function AuthToast({ toast, onClose }) {
  if (!toast) return null;
  const isSuccess = toast.type === "success";
  const isError = toast.type === "error";
  const isInfo = toast.type === "info";

  return (
    <div className={`toast-wrapper ${isInfo ? "warning" : toast.type}`}>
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
          {isInfo && (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          )}
        </div>
        <div className="toast-body">
          <div className="toast-title-text">{toast.title}</div>
          <div className="toast-msg-text">{toast.message}</div>
        </div>
        <button type="button" className="toast-dismiss-btn" onClick={onClose} aria-label="Dismiss">
          ✕
        </button>
      </div>
    </div>
  );
}

export default function Login({ configured, initialMessage, onSuccess }) {
  const [mode, setMode] = useState("login"); // "login" | "forgot1" | "forgot2"
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPw, setShowPw] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  // Forgot password state
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPw, setShowNewPw] = useState(false);
  const [resetHint, setResetHint] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  // Validation & feedback
  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [toast, setToast] = useState(
    initialMessage ? { type: "error", title: "Session Expired", message: initialMessage, id: 1 } : null
  );

  const showPopup = (type, title, message) => {
    setToast({ type, title, message, id: Date.now() });
    if (type === "error") {
      setShake(false);
      requestAnimationFrame(() => setShake(true));
    }
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.type === "error" ? 6000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const handleCaps = (e) => {
    if (e.getModifierState) setCapsLock(e.getModifierState("CapsLock"));
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setTouched({});
    setErrors({});
    if (nextMode === "login") {
      setResetCode("");
      setNewPassword("");
      setConfirmPassword("");
      setResetHint("");
    }
  };

  const validateField = (field, value, extra = {}) => {
    if (field === "loginId") return validateLoginId(value);
    if (field === "password") return validateLoginPassword(value);
    if (field === "resetCode") return validateResetCode(value);
    if (field === "newPassword") return validateNewPassword(value);
    if (field === "confirmPassword") {
      if (!value) return "Please confirm your new password.";
      if (value !== (extra.newPassword ?? newPassword)) return "Passwords do not match.";
      return "";
    }
    return "";
  };

  const onBlur = (field, value) => {
    setTouched((p) => ({ ...p, [field]: true }));
    setErrors((p) => ({ ...p, [field]: validateField(field, value) }));
  };

  const onChangeValidated = (field, setter, value, extra = {}) => {
    setter(value);
    if (touched[field]) {
      setErrors((p) => ({ ...p, [field]: validateField(field, value, extra) }));
    }
    if (field === "newPassword" && touched.confirmPassword) {
      setErrors((p) => ({
        ...p,
        confirmPassword: validateField("confirmPassword", confirmPassword, { newPassword: value }),
      }));
    }
  };

  const submitLogin = async (e) => {
    e.preventDefault();
    const eId = validateLoginId(loginId);
    const ePw = validateLoginPassword(password);
    setTouched({ loginId: true, password: true });
    setErrors({ loginId: eId, password: ePw });
    if (eId || ePw) {
      showPopup("error", "Validation Failed", eId || ePw);
      return;
    }

    setBusy(true);
    try {
      const res = await loginUser({ loginId: loginId.trim(), password, rememberMe });
      setAuthToken(res.token, rememberMe);
      showPopup("success", "Login Successful!", `Welcome back, ${res.user.name || res.user.loginId}. Loading dashboard…`);
      setTimeout(() => {
        onSuccess(res.user);
      }, 650);
    } catch (err) {
      showPopup("error", "Login Failed", err.message);
      setBusy(false);
    }
  };

  const submitForgotStep1 = async (e) => {
    e.preventDefault();
    const eId = validateLoginId(loginId);
    setTouched({ loginId: true });
    setErrors({ loginId: eId });
    if (eId) {
      showPopup("error", "Invalid Login ID", eId);
      return;
    }

    setBusy(true);
    try {
      const res = await forgotPassword(loginId.trim());
      setResetHint(res.message);
      setResendCooldown(30);
      showPopup("info", "OTP Sent to Email", res.message);
      setMode("forgot2");
      setTouched({});
      setErrors({});
    } catch (err) {
      showPopup("error", "Failed to Send OTP", err.message);
    }
    setBusy(false);
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || busy) return;
    setBusy(true);
    try {
      const res = await forgotPassword(loginId.trim());
      setResetHint(res.message);
      setResendCooldown(30);
      showPopup("info", "OTP Resent", res.message);
    } catch (err) {
      showPopup("error", "Resend Failed", err.message);
    }
    setBusy(false);
  };

  const submitForgotStep2 = async (e) => {
    e.preventDefault();
    const eCode = validateResetCode(resetCode);
    const eNew = validateNewPassword(newPassword);
    const eConf = validateField("confirmPassword", confirmPassword, { newPassword });
    setTouched({ resetCode: true, newPassword: true, confirmPassword: true });
    setErrors({ resetCode: eCode, newPassword: eNew, confirmPassword: eConf });
    if (eCode || eNew || eConf) {
      showPopup("error", "Validation Failed", eCode || eNew || eConf);
      return;
    }

    setBusy(true);
    try {
      const res = await resetPassword({
        loginId: loginId.trim(),
        code: resetCode.trim(),
        newPassword,
        confirmPassword,
      });
      setPassword("");
      setMode("login");
      setTouched({});
      setErrors({});
      showPopup("success", "Password Reset Successful!", res.message);
    } catch (err) {
      showPopup("error", "Reset Failed", err.message);
    }
    setBusy(false);
  };

  const strength = passwordStrength(newPassword);

  return (
    <div className="auth-shell">
      <AuthToast toast={toast} onClose={() => setToast(null)} />

      <div className="auth-bg-orb orb-1" />
      <div className="auth-bg-orb orb-2" />
      <div className="auth-bg-orb orb-3" />
      <div className="auth-grid-overlay" />

      <main className={`auth-single-card ${shake ? "auth-shake" : ""}`} onAnimationEnd={() => setShake(false)}>
        <div className="auth-card-accent-bar" />

        {/* Clean Centered Brand Header */}
        <div className="auth-single-brand">
          <img src="/skmt-logo.png" alt="SKMT Official Logo" className="official-logo-badge auth-logo-badge" />
          <div className="auth-single-brand-text">
            <div className="auth-m-title">
              SKMT FINANCE <span className="brand-badge" lang="ta">சிவகிரி</span>
            </div>
            <div className="auth-m-sub">Cars, Autos &amp; Finance Portal</div>
          </div>
        </div>

        {configured === false && (
          <div className="auth-setup-warning">
            <span>⚙️</span>
            <div>
              <b>Credentials Not Set Yet</b>
              <p>
                Set <code>LOGIN_ID</code> and <code>LOGIN_PASSWORD</code> in <code>skmt-backend/.env</code> and restart the backend server.
              </p>
            </div>
          </div>
        )}

        {/* MODE 1: SIGN IN */}
        {mode === "login" && (
          <div key="login" className="auth-view-animate">
            <div className="auth-card-head">
              <h2 className="auth-card-title">Sign In</h2>
              <p className="auth-card-sub" lang="ta">உள்நுழைய உங்கள் விவரங்களை உள்ளிடவும்</p>
            </div>

            <form className="auth-form" onSubmit={submitLogin} noValidate>
              <div className="auth-field">
                <label className="auth-label" htmlFor="login-id">
                  <span>Login ID</span>
                  <span className="auth-ta" lang="ta">பயனர் ஐடி</span>
                </label>
                <div className={`auth-input-wrap ${errors.loginId ? "has-error" : touched.loginId && !errors.loginId ? "is-valid" : ""}`}>
                  <span className="auth-input-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </span>
                  <input
                    id="login-id"
                    type="text"
                    autoComplete="username"
                    value={loginId}
                    onChange={(e) => onChangeValidated("loginId", setLoginId, e.target.value)}
                    onBlur={() => onBlur("loginId", loginId)}
                    placeholder="Enter your Login ID"
                    className="auth-input"
                  />
                </div>
                {errors.loginId && <p className="auth-field-error">{errors.loginId}</p>}
              </div>

              <div className="auth-field">
                <label className="auth-label" htmlFor="login-pw">
                  <span>Password</span>
                  <span className="auth-ta" lang="ta">கடவுச்சொல்</span>
                </label>
                <div className={`auth-input-wrap ${errors.password ? "has-error" : touched.password && !errors.password ? "is-valid" : ""}`}>
                  <span className="auth-input-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                  </span>
                  <input
                    id="login-pw"
                    type={showPw ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => onChangeValidated("password", setPassword, e.target.value)}
                    onBlur={() => onBlur("password", password)}
                    onKeyUp={handleCaps}
                    onKeyDown={handleCaps}
                    placeholder="Enter your password"
                    className="auth-input has-toggle"
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? "Hide password" : "Show password"}
                  >
                    <EyeIcon open={showPw} />
                  </button>
                </div>
                {capsLock && <p className="auth-caps-warn">⚠ Caps Lock is turned ON</p>}
                {errors.password && <p className="auth-field-error">{errors.password}</p>}
              </div>

              <div className="auth-options-row">
                <label className="auth-checkbox">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Keep me signed in (7 days)</span>
                </label>

                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchMode("forgot1")}
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" className="auth-submit-btn" disabled={busy}>
                {busy ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Signing In…</span>
                  </>
                ) : (
                  <>
                    <span>Sign In</span>
                    <span className="arrow-shift">→</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}

        {/* MODE 2: FORGOT PASSWORD - STEP 1 */}
        {mode === "forgot1" && (
          <div key="forgot1" className="auth-view-animate">
            <div className="auth-card-head">
              <span className="auth-step-pill warn">STEP 1 OF 2</span>
              <h2 className="auth-card-title">Reset Password</h2>
              <p className="auth-card-sub">Enter your Login ID to verify your account</p>
            </div>

            <form className="auth-form" onSubmit={submitForgotStep1} noValidate>
              <div className="auth-field">
                <label className="auth-label" htmlFor="fp-id">
                  <span>Login ID</span>
                  <span className="auth-ta" lang="ta">பயனர் ஐடி</span>
                </label>
                <div className={`auth-input-wrap ${errors.loginId ? "has-error" : ""}`}>
                  <span className="auth-input-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                  </span>
                  <input
                    id="fp-id"
                    type="text"
                    value={loginId}
                    onChange={(e) => onChangeValidated("loginId", setLoginId, e.target.value)}
                    onBlur={() => onBlur("loginId", loginId)}
                    placeholder="Enter your registered Login ID"
                    className="auth-input"
                  />
                </div>
                {errors.loginId && <p className="auth-field-error">{errors.loginId}</p>}
              </div>

              <button type="submit" className="auth-submit-btn" disabled={busy}>
                {busy ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Checking Account…</span>
                  </>
                ) : (
                  <>
                    <span>Verify &amp; Continue</span>
                    <span className="arrow-shift">→</span>
                  </>
                )}
              </button>

              <button type="button" className="auth-back-btn" onClick={() => switchMode("login")}>
                ← Back to Sign In
              </button>
            </form>
          </div>
        )}

        {/* MODE 3: FORGOT PASSWORD - STEP 2 */}
        {mode === "forgot2" && (
          <div key="forgot2" className="auth-view-animate">
            <div className="auth-card-head">
              <span className="auth-step-pill warn">STEP 2 OF 2</span>
              <h2 className="auth-card-title">Set New Password</h2>
              <p className="auth-card-sub">Account: <b>{loginId}</b></p>
            </div>

            {resetHint && (
              <div className="auth-banner info">
                <span>🔐</span>
                <span>{resetHint}</span>
              </div>
            )}

            <form className="auth-form" onSubmit={submitForgotStep2} noValidate>
                  <div className="auth-field">
                    <div className="auth-label">
                      <label htmlFor="fp-code">6-Digit OTP Code</label>
                      <button
                        type="button"
                        className="auth-link-btn"
                        disabled={resendCooldown > 0 || busy}
                        onClick={handleResendOtp}
                      >
                        {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend OTP"}
                      </button>
                    </div>
                    <div className={`auth-input-wrap ${errors.resetCode ? "has-error" : ""}`}>
                      <span className="auth-input-icon">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                        </svg>
                      </span>
                      <input
                        id="fp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={32}
                        value={resetCode}
                        onChange={(e) => onChangeValidated("resetCode", setResetCode, e.target.value)}
                        onBlur={() => onBlur("resetCode", resetCode)}
                        placeholder="Enter 6-digit OTP from your email"
                        className="auth-input mono"
                      />
                    </div>
                    {errors.resetCode && <p className="auth-field-error">{errors.resetCode}</p>}
                  </div>

              <div className="auth-field">
                <label className="auth-label" htmlFor="fp-newpw">
                  <span>New Password</span>
                </label>
                <div className={`auth-input-wrap ${errors.newPassword ? "has-error" : touched.newPassword && !errors.newPassword ? "is-valid" : ""}`}>
                  <span className="auth-input-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                  </span>
                  <input
                    id="fp-newpw"
                    type={showNewPw ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => onChangeValidated("newPassword", setNewPassword, e.target.value)}
                    onBlur={() => onBlur("newPassword", newPassword)}
                    placeholder="Min 6 chars, letter + number"
                    className="auth-input has-toggle"
                  />
                  <button type="button" className="auth-eye-btn" onClick={() => setShowNewPw((s) => !s)}>
                    <EyeIcon open={showNewPw} />
                  </button>
                </div>
                {errors.newPassword && <p className="auth-field-error">{errors.newPassword}</p>}

                {newPassword && (
                  <div className="pw-strength-box">
                    <div className="pw-strength-bars">
                      {[1, 2, 3, 4].map((n) => (
                        <span key={n} className={`pw-bar ${strength.score >= n ? strength.cls : ""}`} />
                      ))}
                    </div>
                    <span className={`pw-strength-lbl ${strength.cls}`}>{strength.label}</span>
                  </div>
                )}

                <div className="pw-rules-grid">
                  <span className={newPassword.length >= 6 ? "ok" : ""}>✓ 6+ chars</span>
                  <span className={/[A-Za-z]/.test(newPassword) ? "ok" : ""}>✓ 1 letter</span>
                  <span className={/\d/.test(newPassword) ? "ok" : ""}>✓ 1 number</span>
                  <span className={newPassword && !/\s/.test(newPassword) ? "ok" : ""}>✓ No spaces</span>
                </div>
              </div>

              <div className="auth-field">
                <label className="auth-label" htmlFor="fp-confpw">
                  <span>Confirm New Password</span>
                </label>
                <div className={`auth-input-wrap ${errors.confirmPassword ? "has-error" : touched.confirmPassword && !errors.confirmPassword ? "is-valid" : ""}`}>
                  <span className="auth-input-icon">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </span>
                  <input
                    id="fp-confpw"
                    type={showNewPw ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => onChangeValidated("confirmPassword", setConfirmPassword, e.target.value)}
                    onBlur={() => onBlur("confirmPassword", confirmPassword)}
                    placeholder="Re-enter new password"
                    className="auth-input"
                  />
                </div>
                {errors.confirmPassword && <p className="auth-field-error">{errors.confirmPassword}</p>}
              </div>

              <button type="submit" className="auth-submit-btn" disabled={busy}>
                {busy ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Updating Password…</span>
                  </>
                ) : (
                  <span>Update Password &amp; Sign In</span>
                )}
              </button>

              <button type="button" className="auth-back-btn" onClick={() => switchMode("login")}>
                ← Cancel &amp; Back to Sign In
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
