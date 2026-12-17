import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");
const AUDIT_FILE = path.join(DATA_DIR, "audit.json");
const MAX_LOGS = 300;
const MAX_SESSIONS = 100;

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(AUDIT_FILE)) {
    return { sessions: [], logs: [] };
  }
  try {
    const raw = fs.readFileSync(AUDIT_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return { sessions: [], logs: [] };
  }
}

let store = ensureStore();

function persist() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(AUDIT_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch (e) {
    console.error("Audit persist error:", e.message);
  }
}

export function getClientIp(req) {
  const fwd = String(req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  const raw = fwd || req?.ip || req?.socket?.remoteAddress || "local";
  return raw.replace(/^::ffff:/, "");
}

export function parseUserAgent(uaRaw) {
  const ua = String(uaRaw || "");
  let deviceType = "Desktop";
  if (/ipad|tablet|playbook|silk/i.test(ua)) deviceType = "Tablet";
  else if (/mobile|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua)) deviceType = "Mobile";

  let os = "Unknown OS";
  if (/windows nt/i.test(ua)) os = "Windows";
  else if (/android/i.test(ua)) os = "Android";
  else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = "Opera";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/safari/i.test(ua)) browser = "Safari";

  return {
    deviceType,
    os,
    browser,
    label: `${browser} on ${os} (${deviceType})`,
  };
}

export function registerSession({ jti, loginId, name, req, expiresAt }) {
  const now = new Date().toISOString();
  const ua = String(req?.headers?.["user-agent"] || "");
  const parsed = parseUserAgent(ua);
  const ip = getClientIp(req);

  const rec = {
    id: jti,
    loginId,
    name: name || loginId,
    deviceType: parsed.deviceType,
    os: parsed.os,
    browser: parsed.browser,
    device: parsed.label,
    userAgent: ua.slice(0, 220),
    ip,
    loginAt: now,
    lastActiveAt: now,
    expiresAt: new Date(expiresAt).toISOString(),
    revoked: false,
    revokedAt: null,
  };

  store.sessions = [rec, ...store.sessions.filter((s) => s.id !== jti)].slice(0, MAX_SESSIONS);
  persist();
  return rec;
}

export function touchSession(jti, req, user) {
  if (!jti) return;
  const nowMs = Date.now();
  let rec = store.sessions.find((s) => s.id === jti);
  if (!rec && user) {
    // Re-register if server restarted on ephemeral storage with an already-signed valid token
    rec = registerSession({
      jti,
      loginId: user.sub,
      name: user.sub,
      req,
      expiresAt: (user.exp || Math.floor(nowMs / 1000) + 3600) * 1000,
    });
    return;
  }
  if (!rec) return;

  const lastMs = Date.parse(rec.lastActiveAt || 0);
  if (nowMs - lastMs > 60 * 1000) {
    rec.lastActiveAt = new Date(nowMs).toISOString();
    rec.ip = getClientIp(req) || rec.ip;
    persist();
  }
}

export function isSessionRevoked(jti) {
  if (!jti) return false;
  const rec = store.sessions.find((s) => s.id === jti);
  return Boolean(rec?.revoked);
}

export function revokeSession(jti) {
  const rec = store.sessions.find((s) => s.id === jti);
  if (!rec) return false;
  rec.revoked = true;
  rec.revokedAt = new Date().toISOString();
  persist();
  return true;
}

export function revokeOtherSessions(currentJti) {
  const now = new Date().toISOString();
  let count = 0;
  for (const s of store.sessions) {
    if (s.id !== currentJti && !s.revoked && Date.parse(s.expiresAt) > Date.now()) {
      s.revoked = true;
      s.revokedAt = now;
      count++;
    }
  }
  if (count > 0) persist();
  return count;
}

export function addAuditLog({ action, status = "success", req, sessionId = null, details = "" }) {
  const ua = String(req?.headers?.["user-agent"] || "");
  const parsed = parseUserAgent(ua);
  const entry = {
    id: crypto.randomBytes(6).toString("hex"),
    timestamp: new Date().toISOString(),
    action,
    status,
    device: parsed.label,
    deviceType: parsed.deviceType,
    ip: getClientIp(req),
    sessionId,
    details,
  };
  store.logs = [entry, ...store.logs].slice(0, MAX_LOGS);
  persist();
  return entry;
}

export function getAuditSnapshot(currentJti) {
  const now = Date.now();
  const sessions = store.sessions.map((s) => {
    const expired = Date.parse(s.expiresAt) <= now;
    const active = !s.revoked && !expired;
    return {
      ...s,
      active,
      expired,
      isCurrent: s.id === currentJti,
    };
  });

  const activeSessions = sessions.filter((s) => s.active);
  const lastLogin = store.logs.find((l) => l.action === "LOGIN") || null;
  const lastBackup = store.logs.find((l) => l.action === "BACKUP_EXPORT") || null;

  return {
    activeCount: activeSessions.length,
    totalSessions: sessions.length,
    totalLogs: store.logs.length,
    lastLogin,
    lastBackup,
    sessions,
    logs: store.logs,
  };
}
