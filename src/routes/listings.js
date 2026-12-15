const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const crypto = require("crypto");
const { getDb } = require("../db");
const config = require("../config");
const { optionalAuth, requireAuth } = require("../middleware/auth");

const router = express.Router();

const SALE_CATEGORIES = ["Electronics", "Books & Notes", "Clothing", "Furniture", "Services", "Other"];
const LOST_FOUND_CATEGORIES = ["Phone", "Wallet / Bag", "Keys", "ID / Student card", "Electronics", "Clothing", "Other"];
const CONDITIONS = ["new", "like_new", "good", "fair"];
const TYPES = ["sale", "lost", "found"];

function categoriesForType(type) {
  return type === "sale" ? SALE_CATEGORIES : LOST_FOUND_CATEGORIES;
}

function isValidDateString(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function isFutureDate(dateStr) {
  const d = new Date(dateStr + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return true;
  const today = new Date();
  const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const dUtc = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return dUtc > todayUtc;
}

function cleanPhone(phone) {
  return String(phone || "").trim();
}
function isValidPhone(phone) {
  return /^\+?[0-9\s\-()]{7,20}$/.test(phone);
}

function normalizePhoneForWhatsApp(phone) {
  let digits = String(phone || "").replace(/D/g, "");
  if (!digits) return "";
  // If it looks like a local Senegal number (9 digits) or missing country code, prefix 221
  if (!digits.startsWith("221")) {
    // common local formats: 77xxxxxxx (9 digits) or 0xxxxxxxxx
    if (digits.length === 9) {
      digits = "221" + digits;
    } else if (digits.startsWith("0") && digits.length === 10) {
      digits = "221" + digits.slice(1);
    } else if (digits.length < 11) {
      digits = "221" + digits;
    }
  }
  return digits;
}

function mapListingRow(row, viewer, options = {}) {
  const isOwner = viewer && Number(viewer.id) === Number(row.user_id);
  const isAdmin = viewer && viewer.role === "admin";
  const canSeeContact = Boolean(viewer && viewer.email_verified);
  const base = {
    id: row.id,
    user_id: row.user_id,
    type: row.type,
    title: row.title,
    category: row.category,
    item_condition: row.item_condition,
    price: row.price === null || row.price === undefined ? null : Number(row.price),
    location: row.location,
    event_date: row.event_date,
    description: row.description,
    photo_filename: row.photo_filename,
    photo_url: row.photo_filename ? `/uploads/${encodeURIComponent(row.photo_filename)}` : null,
    status: row.status,
    created_at: row.created_at,
    owner_name: row.owner_name || undefined,
    owner_role: row.owner_role || undefined,
    is_owner: isOwner,
  };
  if (canSeeContact) {
    base.contact_phone = row.contact_phone;
    base.contact_phone_whatsapp = normalizePhoneForWhatsApp(row.contact_phone);
  } else {
    base.contact_phone = null;
    base.contact_phone_whatsapp = null;
    base.contact_locked = true;
  }
  // On list endpoints we must never return contact_phone at all
  if (options.stripContact || !canSeeContact) {
    delete base.contact_phone;
    delete base.contact_phone_whatsapp;
  }
  // expose contact_locked only when relevant
  if (canSeeContact) delete base.contact_locked;
  // For admin list views, include owner email context when present
  if (options.includeOwnerEmail && row.owner_email) {
    base.owner_email = row.owner_email;
  }
  // Admin flag
  base.can_manage = Boolean(isOwner || isAdmin);
  return base;
}

function parseListingPayload(body, { partial = false } = {}) {
  const out = {};
  const errors = [];
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (!partial || has("type")) {
    const type = String(body.type || "").trim().toLowerCase();
    if (!TYPES.includes(type)) errors.push("Type must be sale, lost, or found.");
    else out.type = type;
  }
  if (!partial || has("title")) {
    const title = String(body.title || "").trim();
    if (!title || title.length < 3 || title.length > 120) errors.push("Title must be between 3 and 120 characters.");
    else out.title = title;
  }
  if (!partial || has("category")) {
    const category = String(body.category || "").trim();
    out.category = category;
  }
  if (!partial || has("item_condition")) {
    const raw = body.item_condition;
    const v = raw === undefined || raw === null || String(raw).trim() === "" ? null : String(raw).trim().toLowerCase();
    if (v !== null && !CONDITIONS.includes(v)) errors.push("Condition is invalid.");
    else out.item_condition = v;
  }
  if (!partial || has("price")) {
    const raw = body.price;
    if (raw === undefined || raw === null || String(raw).trim() === "") {
      out.price = null;
    } else {
      const n = Number(String(raw).trim());
      if (!Number.isInteger(n) || n < 0 || n > 100000000) errors.push("Price must be a whole number (FCFA).");
      else out.price = n;
    }
  }
  if (!partial || has("location")) {
    const loc = String(body.location || "").trim();
    if (loc.length > 120) errors.push("Location is too long.");
    else out.location = loc || null;
  }
  if (!partial || has("event_date")) {
    const raw = String(body.event_date || "").trim();
    if (!raw) {
      out.event_date = null;
    } else if (!isValidDateString(raw)) {
      errors.push("Event date must be a valid date (YYYY-MM-DD).");
    } else if (isFutureDate(raw)) {
      errors.push("Event date cannot be in the future.");
    } else {
      out.event_date = raw;
    }
  }
  if (!partial || has("description")) {
    const desc = String(body.description || "").trim();
    if (desc.length > 1000) errors.push("Description must be 1000 characters or less.");
    else out.description = desc || null;
  }
  if (!partial || has("contact_phone")) {
    const phone = cleanPhone(body.contact_phone);
    if (!phone || !isValidPhone(phone)) errors.push("A valid contact phone number is required.");
    else out.contact_phone = phone;
  }

  // Cross-field validation when we know the type
  const type = out.type || (partial ? null : null);
  if (type) {
    const allowedCats = categoriesForType(type);
    if (!out.category || !allowedCats.includes(out.category)) {
      errors.push("Please select a valid category.");
    }
    if (type === "sale") {
      // condition/price allowed; event_date should be null
      out.event_date = null;
    } else {
      // lost/found: no price/condition
      out.price = null;
      out.item_condition = null;
    }
  } else if (!partial) {
    // no type, category validation already flagged
  }

  return { data: out, errors };
}

// Multer setup
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : "";
    cb(null, crypto.randomBytes(16).toString("hex") + safeExt);
  },
});

function fileFilter(req, file, cb) {
  const allowedMime = ["image/jpeg", "image/png", "image/webp"];
  const ext = path.extname(file.originalname || "").toLowerCase();
  const allowedExt = [".jpg", ".jpeg", ".png", ".webp"];
  if (!allowedMime.includes(file.mimetype) || !allowedExt.includes(ext)) {
    return cb(new Error("Only JPG, PNG, and WEBP images are allowed."));
  }
  cb(null, true);
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.maxUploadBytes, files: 1 },
});

function uploadSinglePhoto(req, res, next) {
  upload.single("photo")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: "Photo must be 5 MB or smaller." });
      return res.status(400).json({ error: "Upload error: " + err.message });
    }
    return res.status(400).json({ error: err.message || "Invalid upload." });
  });
}

function removePhoto(filename) {
  if (!filename) return;
  const p = path.join(config.uploadDir, filename);
  fs.promises.unlink(p).catch(() => {});
}

// GET /api/listings - public browse (no contact_phone)
router.get("/", optionalAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const type = String(req.query.type || "").trim().toLowerCase();
    const category = String(req.query.category || "").trim();
    const q = String(req.query.q || "").trim();
    const page = Math.max(1, parseInt(req.query.page || "1", 10) || 1);
    const limit = 20;
    const offset = (page - 1) * limit;

    const where = ["l.status = 'open'"];
    const params = [];
    if (type) {
      if (!TYPES.includes(type)) return res.status(400).json({ error: "Invalid type filter." });
      where.push("l.type = ?");
      params.push(type);
    }
    if (category) {
      where.push("l.category = ?");
      params.push(category);
    }
    if (q) {
      if (q.length > 100) return res.status(400).json({ error: "Search query is too long." });
      where.push("(l.title LIKE ? OR l.description LIKE ? OR l.location LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
    const countRow = db.prepare(`SELECT COUNT(*) AS total FROM listings l ${whereSql}`).get(...params);
    const total = Number(countRow.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const rows = db.prepare(
      `SELECT l.id, l.user_id, l.type, l.title, l.category, l.item_condition, l.price, l.location,
              l.event_date, l.description, l.photo_filename, l.status, l.created_at,
              u.full_name AS owner_name, u.role AS owner_role
       FROM listings l
       JOIN users u ON u.id = l.user_id
       ${whereSql}
       ORDER BY l.created_at DESC
       LIMIT ? OFFSET ?`
    ).all(...params, limit, offset);

    const listings = rows.map((r) => mapListingRow(r, req.user, { stripContact: true }));
    return res.json({ listings, page, totalPages, total, limit });
  } catch (err) {
    next(err);
  }
});

// GET /api/listings/mine - current user's listings (includes closed)
router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const rows = db.prepare(
      `SELECT l.id, l.user_id, l.type, l.title, l.category, l.item_condition, l.price, l.location,
              l.event_date, l.description, l.contact_phone, l.photo_filename, l.status, l.created_at,
              u.full_name AS owner_name, u.role AS owner_role
       FROM listings l JOIN users u ON u.id = l.user_id
       WHERE l.user_id = ?
       ORDER BY l.created_at DESC`
    ).all(req.user.id);
    const listings = rows.map((r) => {
      const mapped = mapListingRow(r, req.user, { stripContact: false });
      // owner should always see their own contact
      mapped.contact_phone = r.contact_phone;
      mapped.contact_phone_whatsapp = normalizePhoneForWhatsApp(r.contact_phone);
      delete mapped.contact_locked;
      return mapped;
    });
    return res.json({ listings });
  } catch (err) {
    next(err);
  }
});

// GET /api/listings/:id - detail (contact shown only to logged-in verified users)
router.get("/:id", optionalAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid listing id." });
    const db = getDb();
    const row = db.prepare(
      `SELECT l.*, u.full_name AS owner_name, u.role AS owner_role
       FROM listings l JOIN users u ON u.id = l.user_id
       WHERE l.id = ? LIMIT 1`
    ).get(id);
    if (!row) return res.status(404).json({ error: "Listing not found." });
    // Only owner/admin can view a closed listing
    const viewer = req.user;
    const isOwner = viewer && Number(viewer.id) === Number(row.user_id);
    const isAdmin = viewer && viewer.role === "admin";
    if (row.status !== "open" && !isOwner && !isAdmin) {
      return res.status(404).json({ error: "Listing not found." });
    }
    const listing = mapListingRow(row, viewer, { stripContact: false });
    return res.json({ listing });
  } catch (err) {
    next(err);
  }
});

// POST /api/listings - create
router.post("/", requireAuth, uploadSinglePhoto, async (req, res, next) => {
  const photoFilename = req.file ? req.file.filename : null;
  try {
    const { data, errors } = parseListingPayload(req.body, { partial: false });
    if (errors.length) {
      if (photoFilename) removePhoto(photoFilename);
      return res.status(400).json({ error: errors[0], errors });
    }
    const db = getDb();
    const result = db.prepare(
      `INSERT INTO listings
        (user_id, type, title, category, item_condition, price, location, event_date, description, contact_phone, photo_filename, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')`
    ).run(
      req.user.id,
      data.type,
      data.title,
      data.category,
      data.item_condition,
      data.price,
      data.location,
      data.event_date,
      data.description,
      data.contact_phone,
      photoFilename
    );
    return res.status(201).json({ message: "Listing created.", id: result.lastInsertRowid });
  } catch (err) {
    if (photoFilename) removePhoto(photoFilename);
    next(err);
  }
});

function canManageListing(user, listingRow) {
  if (!user) return false;
  if (user.role === "admin") return true;
  return Number(user.id) === Number(listingRow.user_id);
}

function getListingById(id) {
  const db = getDb();
  return db.prepare("SELECT * FROM listings WHERE id = ? LIMIT 1").get(id) || null;
}

// PATCH /api/listings/:id - edit
router.patch("/:id", requireAuth, uploadSinglePhoto, async (req, res, next) => {
  const newPhoto = req.file ? req.file.filename : null;
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      if (newPhoto) removePhoto(newPhoto);
      return res.status(400).json({ error: "Invalid listing id." });
    }
    const existing = getListingById(id);
    if (!existing) {
      if (newPhoto) removePhoto(newPhoto);
      return res.status(404).json({ error: "Listing not found." });
    }
    if (!canManageListing(req.user, existing)) {
      if (newPhoto) removePhoto(newPhoto);
      return res.status(403).json({ error: "You do not have permission to edit this listing." });
    }

    // Merge existing with incoming for full validation
    const merged = {
      type: req.body.type !== undefined ? req.body.type : existing.type,
      title: req.body.title !== undefined ? req.body.title : existing.title,
      category: req.body.category !== undefined ? req.body.category : existing.category,
      item_condition: req.body.item_condition !== undefined ? req.body.item_condition : existing.item_condition,
      price: req.body.price !== undefined ? req.body.price : existing.price,
      location: req.body.location !== undefined ? req.body.location : existing.location,
      event_date: req.body.event_date !== undefined ? req.body.event_date : existing.event_date,
      description: req.body.description !== undefined ? req.body.description : existing.description,
      contact_phone: req.body.contact_phone !== undefined ? req.body.contact_phone : existing.contact_phone,
    };
    const { data, errors } = parseListingPayload(merged, { partial: false });
    if (errors.length) {
      if (newPhoto) removePhoto(newPhoto);
      return res.status(400).json({ error: errors[0], errors });
    }

    const removePhotoFlag = String(req.body.remove_photo || "") === "1";
    let finalPhoto = existing.photo_filename;
    if (newPhoto) {
      finalPhoto = newPhoto;
    } else if (removePhotoFlag) {
      finalPhoto = null;
    }

    const db = getDb();
    db.prepare(
      `UPDATE listings SET type=?, title=?, category=?, item_condition=?, price=?, location=?, event_date=?, description=?, contact_phone=?, photo_filename=?
       WHERE id=?`
    ).run(
      data.type,
      data.title,
      data.category,
      data.item_condition,
      data.price,
      data.location,
      data.event_date,
      data.description,
      data.contact_phone,
      finalPhoto,
      id
    );

    if (newPhoto && existing.photo_filename && existing.photo_filename !== newPhoto) {
      removePhoto(existing.photo_filename);
    }
    if (!newPhoto && removePhotoFlag && existing.photo_filename) {
      removePhoto(existing.photo_filename);
    }

    return res.json({ message: "Listing updated." });
  } catch (err) {
    if (newPhoto) removePhoto(newPhoto);
    next(err);
  }
});

// PATCH /api/listings/:id/status - close/reopen
router.patch("/:id/status", requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const status = String(req.body.status || "").trim().toLowerCase();
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid listing id." });
    if (!["open", "closed"].includes(status)) return res.status(400).json({ error: "Status must be open or closed." });
    const existing = getListingById(id);
    if (!existing) return res.status(404).json({ error: "Listing not found." });
    if (!canManageListing(req.user, existing)) return res.status(403).json({ error: "You do not have permission to modify this listing." });
    const db = getDb();
    db.prepare("UPDATE listings SET status = ? WHERE id = ?").run(status, id);
    return res.json({ message: status === "closed" ? "Listing closed." : "Listing reopened." });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/listings/:id
router.delete("/:id", requireAuth, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid listing id." });
    const existing = getListingById(id);
    if (!existing) return res.status(404).json({ error: "Listing not found." });
    if (!canManageListing(req.user, existing)) return res.status(403).json({ error: "You do not have permission to delete this listing." });
    const db = getDb();
    db.prepare("DELETE FROM listings WHERE id = ?").run(id);
    if (existing.photo_filename) removePhoto(existing.photo_filename);
    return res.json({ message: "Listing deleted." });
  } catch (err) {
    next(err);
  }
});

module.exports = router;

