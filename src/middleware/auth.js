const jwt = require("jsonwebtoken");
const config = require("../config");
const { getDb } = require("../db");

async function resolveUser(req) {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1];
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return null;
  }
  if (!payload || !payload.id) return null;
  const db = getDb();
  const user = db.prepare(
    "SELECT id, full_name, email, phone, role, email_verified, created_at FROM users WHERE id = ? LIMIT 1"
  ).get(payload.id);
  if (!user) return null;
  user.email_verified = Boolean(user.email_verified);
  return user;
}

async function optionalAuth(req, res, next) {
  try {
    const user = await resolveUser(req);
    req.user = user || null;
    next();
  } catch (err) {
    next(err);
  }
}

async function requireAuth(req, res, next) {
  try {
    const user = await resolveUser(req);
    if (!user) {
      return res.status(401).json({ error: "Authentication required. Please log in." });
    }
    if (!user.email_verified) {
      return res.status(403).json({ error: "Please verify your email before continuing.", code: "EMAIL_NOT_VERIFIED" });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Authentication required." });
  }
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin access required." });
  }
  next();
}

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  });
}

module.exports = { optionalAuth, requireAuth, requireAdmin, signToken };
