import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import {
  registerSession,
  touchSession,
  isSessionRevoked,
  revokeSession,
  addAuditLog,
} from "../services/audit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.resolve(__dirname, "../../.env");

const E = (status, message) => Object.assign(new Error(message), { status });

function getSecret() {
  const s = (process.env.AUTH_SECRET || "").trim();
  if (s) return s;
  const seed = `${ENV_PATH}:${process.env.LOGIN_ID || ""}:${process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || ""}:${process.env.SHEET_ID || "skmt-local"}`;
  return crypto.createHash("sha256").update(seed).digest("hex");
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCreds() {
  return {
    name: (process.env.LOGIN_NAME || "").trim(),
    loginId: (process.env.LOGIN_ID || "").trim(),
    password: process.env.LOGIN_PASSWORD || "",
    resetKey: (process.env.RESET_KEY || "").trim(),
  };
}

export function isAuthConfigured() {
  const { loginId, password } = getCreds();
  return Boolean(loginId && password);
}

// Timing-safe comparison via SHA-256 digests (avoids length leaks)
function safeEq(a, b) {
  const ha = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const hb = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(ha, hb);
}

let passwordVersion = 1;
const revokedTokens = new Set();

function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

export function signToken(loginId, rememberMe = false) {
  const now = Math.floor(Date.now() / 1000);
  const ttl = rememberMe ? 7 * 24 * 3600 : 12 * 3600; // 7 days or 12 hours
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      sub: loginId,
      pv: passwordVersion,
      iat: now,
      exp: now + ttl,
      jti: crypto.randomBytes(12).toString("hex"),
    })
  );
  const data = `${header}.${payload}`;
  const sig = crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");
  const jti = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).jti;
  return { token: `${data}.${sig}`, expiresAt: (now + ttl) * 1000, jti };
}

export function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  if (revokedTokens.has(token)) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = crypto.createHmac("sha256", getSecret()).update(`${header}.${payload}`).digest("base64url");
  if (!safeEq(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.exp || Math.floor(Date.now() / 1000) > data.exp) return null;
    if (data.pv !== passwordVersion) return null;
    if (isSessionRevoked(data.jti)) return null;
    const { loginId } = getCreds();
    if (!loginId || !safeEq(data.sub, loginId)) return null;
    return data;
  } catch {
    return null;
  }
}

export function extractBearer(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  return authHeader.slice(7).trim() || null;
}

export function requireAuth(req, res, next) {
  const token = extractBearer(req);
  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: "Session expired or unauthorized. Please sign in." });
  }
  const { name, loginId } = getCreds();
  touchSession(user.jti, req, user);
  req.user = { loginId: user.sub, name: name || user.sub };
  req.sessionId = user.jti;
  req.authToken = token;
  next();
}

// Simple in-memory rate limiter for brute-force protection
const attempts = new Map();
function checkRateLimit(key) {
  const rec = attempts.get(key);
  if (!rec) return;
  const now = Date.now();
  if (rec.lockedUntil && now < rec.lockedUntil) {
    const secs = Math.ceil((rec.lockedUntil - now) / 1000);
    throw E(429, `Too many failed attempts. Please wait ${secs} seconds and try again.`);
  }
  if (rec.lockedUntil && now >= rec.lockedUntil) {
    attempts.delete(key);
  }
}
function recordFailure(key) {
  const rec = attempts.get(key) || { count: 0, lockedUntil: 0 };
  rec.count += 1;
  if (rec.count >= 5) {
    rec.lockedUntil = Date.now() + 60 * 1000; // 60s cooldown
    rec.count = 0;
  }
  attempts.set(key, rec);
}
function clearFailures(key) {
  attempts.delete(key);
}

// In-memory OTP store for forgot password when RESET_KEY is not set
let activeResetOtp = null; // { code, loginId, expiresAt, tries }

function updateEnvPassword(newPassword) {
  process.env.LOGIN_PASSWORD = newPassword;
  if (!fs.existsSync(ENV_PATH)) return;
  const raw = fs.readFileSync(ENV_PATH, "utf8");
  const lines = raw.split(/\r?\n/);
  let found = false;
  const updated = lines.map((line) => {
    if (/^\s*LOGIN_PASSWORD\s*=/.test(line)) {
      found = true;
      return `LOGIN_PASSWORD=${newPassword}`;
    }
    return line;
  });
  if (!found) updated.push(`LOGIN_PASSWORD=${newPassword}`);
  fs.writeFileSync(ENV_PATH, updated.join("\n"), "utf8");
}

export function registerAuthRoutes(app) {
  app.get("/api/auth/status", (req, res) => {
    const token = extractBearer(req);
    const user = verifyToken(token);
    const creds = getCreds();
    res.json({
      configured: isAuthConfigured(),
      authenticated: Boolean(user),
      user: user ? { loginId: user.sub, name: creds.name || user.sub } : null,
      hasResetKey: Boolean(creds.resetKey),
    });
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({
      authenticated: true,
      configured: isAuthConfigured(),
      user: req.user,
    });
  });

  app.post("/api/auth/login", (req, res) => {
    try {
      const ipKey = `login:${req.ip || "local"}`;
      checkRateLimit(ipKey);

      if (!isAuthConfigured()) {
        throw E(503, "Login credentials are not configured. Set LOGIN_ID and LOGIN_PASSWORD in backend/.env and restart the server.");
      }

      const loginId = String(req.body?.loginId ?? "").trim();
      const password = String(req.body?.password ?? "");
      const rememberMe = Boolean(req.body?.rememberMe);

      if (!loginId || loginId.length < 3) {
        throw E(400, "Enter a valid Login ID (at least 3 characters).");
      }
      if (!password || password.length < 4) {
        throw E(400, "Enter a valid Password (at least 4 characters).");
      }

      const creds = getCreds();
      const idOk = safeEq(loginId, creds.loginId);
      const pwOk = safeEq(password, creds.password);
      if (!idOk || !pwOk) {
        recordFailure(ipKey);
        addAuditLog({
          action: "LOGIN_FAILED",
          status: "error",
          req,
          details: `Failed login attempt for "${loginId}"`,
        });
        throw E(401, "Invalid Login ID or Password.");
      }

      clearFailures(ipKey);
      const { token, expiresAt, jti } = signToken(creds.loginId, rememberMe);
      registerSession({ jti, loginId: creds.loginId, name: creds.name, req, expiresAt });
      addAuditLog({
        action: "LOGIN",
        status: "success",
        req,
        sessionId: jti,
        details: `Signed in as ${creds.name || creds.loginId} (${rememberMe ? "7-day" : "12-hour"} session)`,
      });
      res.json({
        ok: true,
        token,
        expiresAt,
        user: { loginId: creds.loginId, name: creds.name || creds.loginId },
      });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = extractBearer(req);
    if (token) {
      const user = verifyToken(token);
      revokedTokens.add(token);
      if (user?.jti) {
        revokeSession(user.jti);
        addAuditLog({
          action: "LOGOUT",
          status: "success",
          req,
          sessionId: user.jti,
          details: `Signed out (${user.sub})`,
        });
      }
    }
    res.json({ ok: true });
  });

function maskEmail(email) {
  const [local, domain] = String(email).split("@");
  if (!domain) return email;
  const shown = local.length <= 2 ? local[0] : local.slice(0, 2);
  return `${shown}***@${domain}`;
}

async function sendOtpEmail({ to, name, code }) {
  const host = (process.env.SMTP_HOST || "smtp.gmail.com").trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const from = (process.env.MAIL_FROM || "").trim() || `"SKMT Finance" <${user}>`;

  if (!user || !pass) {
    throw E(503, "Email service is not configured. Set SMTP_USER and SMTP_PASS (e.g. Gmail App Password) in backend/.env.");
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const displayName = name || "User";
  await transporter.sendMail({
    from,
    to,
    subject: "SKMT Finance – Password Reset Verification Code",
    text: `Hello ${displayName},\n\nYour 6-digit password reset OTP for SKMT Finance is: ${code}\n\nThis code is valid for 5 minutes. If you did not request this, please ignore this email.`,
    html: `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#f8fafc;border-radius:14px;border:1px solid #e2e8f0;">
        <h2 style="margin:0 0 8px;color:#0f172a;font-size:20px;">SKMT Finance · சிவகிரி</h2>
        <p style="margin:0 0 18px;color:#475569;font-size:14px;">Hello <b>${escapeHtml(displayName)}</b>, use the 6-digit verification code below to reset your password:</p>
        <div style="background:#0f172a;color:#fbbf24;font-family:monospace;font-size:30px;font-weight:800;letter-spacing:8px;text-align:center;padding:16px;border-radius:10px;margin:16px 0;">
          ${code}
        </div>
        <p style="margin:14px 0 0;color:#64748b;font-size:12px;">This OTP expires in <b>5 minutes</b>. If you did not request a password reset, you can safely ignore this email.</p>
      </div>
    `,
  });
}

  app.post("/api/auth/forgot-password", async (req, res) => {
    try {
      const ipKey = `forgot:${req.ip || "local"}`;
      checkRateLimit(ipKey);

      if (!isAuthConfigured()) {
        throw E(503, "Login credentials are not configured yet (set LOGIN_ID and LOGIN_PASSWORD in .env or environment variables).");
      }

      const loginId = String(req.body?.loginId ?? "").trim();
      if (!loginId || !/^[A-Za-z0-9._@-]{3,64}$/.test(loginId)) {
        throw E(400, "Enter a valid Login ID (3–64 characters, no spaces).");
      }

      const creds = getCreds();
      if (!safeEq(loginId, creds.loginId)) {
        recordFailure(ipKey);
        throw E(404, "No account found matching this Login ID.");
      }

      const recipient = (process.env.RESET_EMAIL || "").trim() || (creds.loginId.includes("@") ? creds.loginId : "");
      if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
        throw E(400, "No valid email address found. Use an email as LOGIN_ID or set RESET_EMAIL in backend/.env.");
      }

      clearFailures(ipKey);
      const code = String(crypto.randomInt(100000, 999999));

      await sendOtpEmail({ to: recipient, name: creds.name, code });

      activeResetOtp = {
        code,
        loginId: creds.loginId,
        expiresAt: Date.now() + 5 * 60 * 1000,
        tries: 0,
      };

      res.json({
        ok: true,
        mode: "otp",
        email: maskEmail(recipient),
        message: `A 6-digit verification code has been sent to ${maskEmail(recipient)} (valid for 5 minutes).`,
      });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });

  app.post("/api/auth/reset-password", (req, res) => {
    try {
      const ipKey = `reset:${req.ip || "local"}`;
      checkRateLimit(ipKey);

      if (!isAuthConfigured()) {
        throw E(503, "Login credentials are not configured yet (set LOGIN_ID and LOGIN_PASSWORD in .env or environment variables).");
      }

      const loginId = String(req.body?.loginId ?? "").trim();
      const code = String(req.body?.code ?? "").trim();
      const newPassword = String(req.body?.newPassword ?? "");
      const confirmPassword = String(req.body?.confirmPassword ?? "");

      if (!loginId) throw E(400, "Login ID is required.");
      if (!code || code.length < 4) throw E(400, "Verification code / Recovery key is required.");
      if (newPassword.length < 6) throw E(400, "New password must be at least 6 characters.");
      if (/\s/.test(newPassword)) throw E(400, "New password cannot contain spaces.");
      if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
        throw E(400, "New password must include at least one letter and one number.");
      }
      if (newPassword !== confirmPassword) {
        throw E(400, "Passwords do not match.");
      }

      const creds = getCreds();
      if (!safeEq(loginId, creds.loginId)) {
        recordFailure(ipKey);
        throw E(401, "Invalid Login ID.");
      }

      let verified = false;
      if (creds.resetKey && safeEq(code, creds.resetKey)) {
        verified = true;
      } else if (activeResetOtp && safeEq(loginId, activeResetOtp.loginId)) {
        if (Date.now() > activeResetOtp.expiresAt) {
          activeResetOtp = null;
          throw E(400, "Verification code has expired. Please request a new one.");
        }
        activeResetOtp.tries += 1;
        if (activeResetOtp.tries > 5) {
          activeResetOtp = null;
          throw E(429, "Too many invalid verification attempts. Please request a new code.");
        }
        if (safeEq(code, activeResetOtp.code)) {
          verified = true;
        }
      }

      if (!verified) {
        recordFailure(ipKey);
        throw E(401, "Invalid verification code or recovery key.");
      }

      clearFailures(ipKey);
      activeResetOtp = null;
      passwordVersion += 1;
      updateEnvPassword(newPassword);
      addAuditLog({
        action: "PASSWORD_RESET",
        status: "success",
        req,
        details: `Password updated for ${creds.loginId}`,
      });

      res.json({
        ok: true,
        message: "Password has been reset successfully. You can now sign in with your new password.",
      });
    } catch (e) {
      res.status(e.status || 500).json({ error: e.message });
    }
  });
}
