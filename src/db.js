const path = require("path");
const fs = require("fs");

let Database;
try {
  // Prefer Node's built-in SQLite (no native build needed). Fallback to better-sqlite3.
  ({ DatabaseSync: Database } = require("node:sqlite"));
} catch (e) {
  Database = require("better-sqlite3");
}

const config = require("./config");

let db;

function initDatabase() {
  const dataDir = path.resolve(__dirname, "..", "data");
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, "daust.db");

  db = new Database(dbPath);
  if (typeof db.pragma === "function") {
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
  } else {
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT,
      role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','staff','admin')),
      email_verified INTEGER NOT NULL DEFAULT 0,
      verify_token TEXT,
      verify_expires TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('sale','lost','found')),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      item_condition TEXT CHECK (item_condition IN ('new','like_new','good','fair') OR item_condition IS NULL),
      price INTEGER,
      location TEXT,
      event_date TEXT,
      description TEXT,
      contact_phone TEXT NOT NULL,
      photo_filename TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  db.exec(`CREATE INDEX IF NOT EXISTS idx_listings_type_status ON listings(type, status);`);

  if (config.adminEmail) {
    db.prepare("UPDATE users SET role = 'admin' WHERE LOWER(email) = ?").run(config.adminEmail);
  }

  return db;
}

function getDb() {
  if (!db) throw new Error("Database not initialized. Call initDatabase() first.");
  return db;
}

module.exports = { initDatabase, getDb };
