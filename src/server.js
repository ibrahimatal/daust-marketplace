const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const config = require("./config");
const { initDatabase } = require("./db");
const { optionalAuth } = require("./middleware/auth");

const authRoutes = require("./routes/auth");
const listingRoutes = require("./routes/listings");
const adminRoutes = require("./routes/admin");

async function main() {
  // Ensure upload dir exists
  fs.mkdirSync(config.uploadDir, { recursive: true });

  try {
    initDatabase();
    console.log("[DB] Database and tables are ready.");
  } catch (err) {
    console.error("[DB] Failed to initialize the database.");
    console.error(`[DB] ${err.code || err.name}: ${err.message}`);
    process.exit(1);
  }

  const app = express();
  app.set("trust proxy", 1);

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        "img-src": ["'self'", "data:", "blob:"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
        "connect-src": ["'self'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "frame-ancestors": ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-site" },
  }));

  app.use(express.json({ limit: "200kb" }));
  app.use(express.urlencoded({ extended: false }));

  // Rate limits for auth endpoints
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests. Please try again later." },
  });
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);
  app.use("/api/auth/resend-verification", authLimiter);

  // Attach optional user for public routes that need to know viewer
  app.use(optionalAuth);

  // Static files
  app.use("/uploads", express.static(config.uploadDir, {
    dotfiles: "deny",
    index: false,
    maxAge: "1d",
  }));
  app.use(express.static(path.resolve(__dirname, "..", "public"), {
    extensions: ["html"],
  }));

  // API routes
  app.use("/api/auth", authRoutes);
  app.use("/api/listings", listingRoutes);
  app.use("/api/admin", adminRoutes);

  // Health check
  app.get("/api/health", (req, res) => {
    res.json({ ok: true });
  });

  // 404 for unknown API routes
  app.use("/api", (req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  // SPA fallback
  app.get("*", (req, res) => {
    res.sendFile(path.resolve(__dirname, "..", "public", "index.html"));
  });

  // Error handler
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    console.error("[ERROR]", err);
    if (res.headersSent) return;
    if (err && err.type === "entity.too.large") {
      return res.status(413).json({ error: "Request is too large." });
    }
    const status = err.status && Number.isInteger(err.status) ? err.status : 500;
    const message = status === 500 ? "An unexpected error occurred. Please try again." : err.message;
    res.status(status).json({ error: message });
  });

  app.listen(config.port, () => {
    console.log(`[SERVER] DAUST Marketplace running at ${config.appUrl} (port ${config.port})`);
    if (!config.smtpConfigured) {
      console.log("[MAIL] SMTP is not configured. Verification links will be printed to this console.");
    }
    if (config.adminEmail) {
      console.log(`[ADMIN] Admin promotion email configured: ${config.adminEmail}`);
    }
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
