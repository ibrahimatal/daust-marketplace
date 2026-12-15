const express = require("express");
const { getDb } = require("../db");
const { requireAuth, requireAdmin } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireAdmin);

// GET /api/admin/listings
router.get("/listings", async (req, res, next) => {
  try {
    const db = getDb();
    const rows = db.prepare(
      `SELECT l.id, l.user_id, l.type, l.title, l.category, l.item_condition, l.price, l.location,
              l.event_date, l.description, l.contact_phone, l.photo_filename, l.status, l.created_at,
              u.full_name AS owner_name, u.email AS owner_email, u.role AS owner_role
       FROM listings l
       JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC`
    ).all();
    const listings = rows.map((r) => ({
      id: r.id,
      user_id: r.user_id,
      type: r.type,
      title: r.title,
      category: r.category,
      item_condition: r.item_condition,
      price: r.price === null ? null : Number(r.price),
      location: r.location,
      event_date: r.event_date,
      description: r.description,
      contact_phone: r.contact_phone,
      photo_filename: r.photo_filename,
      photo_url: r.photo_filename ? `/uploads/${encodeURIComponent(r.photo_filename)}` : null,
      status: r.status,
      created_at: r.created_at,
      owner_name: r.owner_name,
      owner_email: r.owner_email,
      owner_role: r.owner_role,
    }));
    return res.json({ listings });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/listings/:id
router.patch("/listings/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const status = String(req.body.status || "").trim().toLowerCase();
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid listing id." });
    if (!["open", "closed"].includes(status)) return res.status(400).json({ error: "Status must be open or closed." });
    const db = getDb();
    const result = db.prepare("UPDATE listings SET status = ? WHERE id = ?").run(status, id);
    if (result.changes === 0) return res.status(404).json({ error: "Listing not found." });
    return res.json({ message: "Listing updated." });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/admin/listings/:id
router.delete("/listings/:id", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid listing id." });
    const db = getDb();
    const row = db.prepare("SELECT photo_filename FROM listings WHERE id = ? LIMIT 1").get(id);
    if (!row) return res.status(404).json({ error: "Listing not found." });
    db.prepare("DELETE FROM listings WHERE id = ?").run(id);
    const photo = row.photo_filename;
    if (photo) {
      const fs = require("fs");
      const path = require("path");
      const config = require("../config");
      fs.promises.unlink(path.join(config.uploadDir, photo)).catch(() => {});
    }
    return res.json({ message: "Listing deleted." });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/users
router.get("/users", async (req, res, next) => {
  try {
    const db = getDb();
    const rows = db.prepare(
      `SELECT id, full_name, email, phone, role, email_verified, created_at
       FROM users ORDER BY created_at DESC`
    ).all();
    const users = rows.map((u) => ({
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      email_verified: Boolean(u.email_verified),
      created_at: u.created_at,
    }));
    return res.json({ users });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/users/:id/role
router.patch("/users/:id/role", async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const role = String(req.body.role || "").trim().toLowerCase();
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid user id." });
    if (!["student", "staff", "admin"].includes(role)) return res.status(400).json({ error: "Invalid role." });
    if (Number(req.user.id) === id && role !== "admin") {
      return res.status(400).json({ error: "You cannot remove your own admin role." });
    }
    const db = getDb();
    const result = db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id);
    if (result.changes === 0) return res.status(404).json({ error: "User not found." });
    return res.json({ message: "User role updated." });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
