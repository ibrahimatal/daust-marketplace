const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { getDb } = require("../db");
const config = require("../config");
const { sendVerificationEmail } = require("../mailer");
const { requireAuth, signToken } = require("../middleware/auth");

const router = express.Router();

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function cleanPhone(phone) {
  return String(phone || "").trim();
}

function isValidPhone(phone) {
  return /^\+?[0-9\s\-()]{7,20}$/.test(phone);
}

function publicUser(row) {
  return {
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    email_verified: Boolean(row.email_verified),
    created_at: row.created_at,
  };
}

function makeToken() {
  return crypto.randomBytes(32).toString("hex");
}

function tokenExpiry() {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
}

router.post("/register", async (req, res, next) => {
  try {
    const fullName = String(req.body.full_name || "").trim();
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    const phone = cleanPhone(req.body.phone);
    const role = String(req.body.role || "").trim().toLowerCase();

    const errors = [];
    if (!fullName || fullName.length < 2 || fullName.length > 100) errors.push("Full name must be between 2 and 100 characters.");
    if (!email || !isValidEmail(email) || email.length > 120) errors.push("A valid email address is required.");
    if (email && !email.endsWith(config.allowedEmailDomain.toLowerCase())) {
      errors.push(`Registration is restricted to DAUST email addresses (${config.allowedEmailDomain}).`);
    }
    if (!password || password.length < 8) errors.push("Password must be at least 8 characters.");
    if (password.length > 128) errors.push("Password is too long.");
    if (!phone || !isValidPhone(phone)) errors.push("A valid phone number is required.");
    if (!["student", "staff"].includes(role)) errors.push("Role must be student or staff.");
    if (errors.length) return res.status(400).json({ error: errors[0], errors });

    const db = getDb();
    const existing = db.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").get(email);
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const autoVerify = config.autoVerifyEmails === true;
    const verifyToken = autoVerify ? null : makeToken();
    const verifyExpires = autoVerify ? null : tokenExpiry();

    let finalRole = role;
    if (config.adminEmail && email === config.adminEmail) {
      finalRole = "admin";
    }

    db.prepare(
      `INSERT INTO users (full_name, email, password_hash, phone, role, email_verified, verify_token, verify_expires)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(fullName, email, passwordHash, phone, finalRole, autoVerify ? 1 : 0, verifyToken, verifyExpires);

    if (!autoVerify) {
      try {
        await sendVerificationEmail({ to: email, fullName, token: verifyToken });
      } catch (mailErr) {
        console.error("[MAIL] Failed to send verification email:", mailErr.message);
        console.log("[MAIL] Fallback verification link:");
        console.log(`${config.appUrl}/#/verify?token=${encodeURIComponent(verifyToken)}`);
      }
    }

    return res.status(201).json({
      message: autoVerify
        ? "Account created. You can now log in."
        : "Account created. Please check your email to verify your account before logging in.",
    });
  } catch (err) {
    next(err);
  }
});

router.get("/verify", async (req, res, next) => {
  try {
    const token = String(req.query.token || "").trim();
    if (!token || token.length > 128) {
      return res.status(400).json({ error: "Invalid verification link." });
    }
    const db = getDb();
    const user = db.prepare(
      "SELECT id, email_verified, verify_expires FROM users WHERE verify_token = ? LIMIT 1"
    ).get(token);
    if (!user) {
      return res.status(400).json({ error: "This verification link is invalid or has already been used." });
    }
    if (user.email_verified) {
      db.prepare("UPDATE users SET verify_token = NULL, verify_expires = NULL WHERE id = ?").run(user.id);
      return res.json({ message: "Your email is already verified. You can log in." });
    }
    const now = new Date();
    const expires = user.verify_expires ? new Date(user.verify_expires) : null;
    if (!expires || expires < now) {
      return res.status(400).json({ error: "This verification link has expired. Please request a new one.", code: "TOKEN_EXPIRED" });
    }
    db.prepare(
      "UPDATE users SET email_verified = 1, verify_token = NULL, verify_expires = NULL WHERE id = ?"
    ).run(user.id);
    return res.json({ message: "Email verified successfully. You can now log in." });
  } catch (err) {
    next(err);
  }
});

router.post("/resend-verification", async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    // Always respond generically to avoid leaking account existence
    const generic = { message: "If an unverified account exists for this email, a new verification link has been sent." };
    if (!email || !isValidEmail(email)) {
      return res.status(200).json(generic);
    }
    const db = getDb();
    const user = db.prepare(
      "SELECT id, full_name, email, email_verified FROM users WHERE email = ? LIMIT 1"
    ).get(email);
    if (!user || user.email_verified) {
      return res.status(200).json(generic);
    }
    const verifyToken = makeToken();
    const verifyExpires = tokenExpiry();
    db.prepare("UPDATE users SET verify_token = ?, verify_expires = ? WHERE id = ?").run(
      verifyToken,
      verifyExpires,
      user.id
    );
    try {
      await sendVerificationEmail({ to: user.email, fullName: user.full_name, token: verifyToken });
    } catch (mailErr) {
      console.error("[MAIL] Failed to resend verification email:", mailErr.message);
      console.log(`[MAIL] Fallback verification link: ${config.appUrl}/#/verify?token=${encodeURIComponent(verifyToken)}`);
    }
    return res.status(200).json(generic);
  } catch (err) {
    next(err);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const db = getDb();
    const user = db.prepare("SELECT * FROM users WHERE email = ? LIMIT 1").get(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    if (!user.email_verified) {
      return res.status(403).json({
        error: "Your email is not verified yet. Please check your inbox or request a new verification link.",
        code: "EMAIL_NOT_VERIFIED",
      });
    }
    const token = signToken(user);
    return res.json({ token, user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, async (req, res) => {
  return res.json({ user: publicUser(req.user) });
});

module.exports = router;

