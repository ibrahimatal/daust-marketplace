const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

function required(name, fallback = undefined) {
  const v = process.env[name];
  if (v === undefined || v === "") {
    if (fallback !== undefined) return fallback;
    return "";
  }
  return v;
}

const config = {
  port: parseInt(process.env.PORT || "3000", 10),
  jwtSecret: process.env.JWT_SECRET || "change-this-to-a-long-random-string",
  jwtExpiresIn: "7d",
  appUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, ""),
  allowedEmailDomain: (process.env.ALLOWED_EMAIL_DOMAIN || "@daust.org").toLowerCase(),
  adminEmail: (process.env.ADMIN_EMAIL || "").trim().toLowerCase(),
  autoVerifyEmails: process.env.AUTO_VERIFY_EMAILS === "true",
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: parseInt(process.env.SMTP_PORT || "587", 10),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || '"DAUST Marketplace <no-reply@daust.org>"',
  },
  uploadDir: path.resolve(__dirname, "..", "uploads"),
  maxUploadBytes: 5 * 1024 * 1024,
};

config.smtpConfigured = Boolean(config.smtp.host && config.smtp.user);

module.exports = config;
