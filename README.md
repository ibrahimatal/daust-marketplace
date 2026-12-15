# DAUST Campus Marketplace & Lost-and-Found

A full-stack web application for the Dakar American University of Science and Technology (DAUST) community. It provides:
- A **campus marketplace** where students and staff can buy and sell items.
- A **lost-and-found** where members can report lost or found items.

The interface is in English. Only users with a DAUST email address (`@daust.org`) can register and log in.

## Tech stack

- **Backend:** Node.js (v18+), Express.js
- **Database:** SQLite (file-based, using `better-sqlite3`; falls back to Node's built-in `node:sqlite` when the native binary isn't available)
- **Auth:** `bcryptjs` (password hashing), `jsonwebtoken` (JWT, 7-day expiry)
- **Email verification:** `nodemailer` (SMTP). If SMTP is not configured, the verification link is printed to the server console for local testing.
- **Uploads:** `multer` (single optional image per listing, JPG/PNG/WEBP, max 5 MB, stored in `uploads/`)
- **Frontend:** Plain HTML, CSS, and vanilla JavaScript (single-page app with hash routing), served by Express from `public/`

## Project structure

```text
daust-marketplace/
├── package.json
├── .env.example
├── .env                  (you create this)
├── README.md
├── data/
│   └── daust.db          # SQLite database (created automatically)
├── src/
│   ├── server.js          # Express app entry point
│   ├── db.js              # SQLite init + automatic table creation
│   ├── config.js          # Environment/config loader
│   ├── mailer.js          # Verification email sender (or console fallback)
│   ├── middleware/
│   │   └── auth.js        # JWT auth helpers (optionalAuth, requireAuth, requireAdmin)
│   └── routes/
│       ├── auth.js        # Register, verify, resend verification, login, me
│       ├── listings.js    # Listing CRUD + browse/detail
│       └── admin.js       # Admin listing/user management
├── public/
│   ├── index.html         # SPA shell
│   ├── style.css          # Styles
│   └── app.js             # Frontend app (hash routing + API calls)
└── uploads/               # Uploaded listing photos (created automatically)
```

## Prerequisites

- **Node.js 18+** (Node 20+ recommended)
- No separate database server required (SQLite is file-based).

## 1. Create your `.env` file

Copy the example file and edit it:

```bash
# Windows (PowerShell)
Copy-Item .env.example .env

# macOS/Linux
cp .env.example .env
```

Open `.env` and set your values:

```env
PORT=3000
JWT_SECRET=replace-with-a-long-random-secret-string
APP_URL=http://localhost:3000
ALLOWED_EMAIL_DOMAIN=@daust.org
ADMIN_EMAIL=admin@daust.org

# Optional SMTP (leave blank for local console verification links)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM="DAUST Marketplace <no-reply@daust.org>"
```

**Important:**
- Set `JWT_SECRET` to a long random string.
- `ADMIN_EMAIL` (optional): if set, that user is promoted to `admin` automatically when the server starts (after the account exists).
- `AUTO_VERIFY_EMAILS` (optional, demo): set to `true` to auto-verify new accounts at registration (no verification email/link). Leave unset (or any other value) to keep the normal email-verification flow.

## 2. Install dependencies

```bash
npm install
```

> Note: `better-sqlite3` includes a native component. On Windows this may require build tools; if the native build is unavailable, the app automatically falls back to Node's built-in `node:sqlite` (Node 22+).

## 3. Start the server

```bash
npm start
```

For development with auto-restart on file changes (Node 18+):

```bash
npm run dev
```

On startup the app will:
1. Create the `data/` folder and `data/daust.db` file if they do not exist.
2. Create the `users` and `listings` tables if they do not exist.
3. Promote `ADMIN_EMAIL` to admin (if configured and the user exists).
4. Start listening on `http://localhost:3000` (or your configured port).

## 4. Open the app

Visit:

```text
http://localhost:3000
```

You will see the login page. Create an account first.

## 5. Test email verification locally (no SMTP)

When SMTP is **not** configured (default), the app does **not** crash. Instead, after registration (or resend verification) it prints the verification link in the server console, like:

```text
============================================================
[MAIL] SMTP not configured. Verification link for: student@daust.org
http://localhost:3000/#/verify?token=...
============================================================
```

Copy that link and open it in your browser to verify the account. Then log in.

**Demo option:** set `AUTO_VERIFY_EMAILS=true` in `.env` to skip email verification entirely (new accounts are created already verified, no verification email is sent). Without this variable (or with any other value), behavior is unchanged.

## 6. Create the first admin

1. Set `ADMIN_EMAIL` in `.env` to the admin's DAUST email (for example `admin@daust.org`).
2. Register that account through the app using the same email.
3. Verify the email (use the console link if SMTP is not configured).
4. Restart the server (or start it after setting `ADMIN_EMAIL`).
5. Log in — the account will have the admin role and the Admin menu will appear.

You can also promote users later from the **Admin > Manage users** page.

## How to use

- **Register:** DAUST email only (`@daust.org`), password minimum 8 characters.
- **Verify email:** required before login.
- **Marketplace / Lost / Found:** browse listings, search, filter by category, open details.
- **Contact info:** phone number + Call/WhatsApp buttons are visible only to logged-in verified members.
- **Post an item:** choose type (sale/lost/found), fill details, optionally upload a photo.
- **My listings:** edit, close/reopen, or delete your own listings.
- **Admin:** manage all listings and user roles.

## Business/security rules implemented

- Registration rejects non-DAUST emails.
- Duplicate emails are rejected.
- Passwords are hashed with bcrypt (cost 10).
- JWT sessions expire after 7 days.
- Email verification token expires after 24 hours.
- Login is blocked until email is verified.
- Listing contact phone is hidden from guests (and never returned by the list endpoint).
- Guests cannot access app pages (UI redirects to login); browse pages are member-only as specified.
- Users can modify only their own listings; admins can modify any listing.
- Server-side validation/sanitization for inputs (type, length, allowed values, dates).
- SQL uses parameterized queries everywhere.
- Uploads accept only JPG/PNG/WEBP images (MIME + extension checked), max 5 MB, random filenames.
- Auth/rate limiting on login/register/resend endpoints (`express-rate-limit`).
- Security headers via `helmet`.
- User-generated text is escaped in the frontend before rendering.

## Database notes

The app creates the SQLite database and tables automatically on startup. Data is stored in `data/daust.db`. Tables:

- `users`: accounts, roles, verification fields
- `listings`: marketplace/lost/found posts (with `user_id` foreign key to `users`)

## Deployment notes

- Set all environment variables securely (do not commit `.env`).
- Use a strong, random `JWT_SECRET`.
- Configure SMTP so verification emails are actually delivered.
- Run behind a reverse proxy (Nginx/Caddy/Apache) with **HTTPS** enabled.
- Set `APP_URL` to your public HTTPS URL (e.g. `https://market.daust.edu.sn`).
- Make sure the `uploads/` and `data/` folders are persistent (mounted volume/disk). Uploaded files and the SQLite DB are stored locally on disk.
- Consider setting `NODE_ENV=production` and using a process manager (PM2/systemd).
- Keep dependencies updated and monitor logs.

## Troubleshooting

- **Server won't start:** check the console error; ensure Node.js 18+ is installed and `npm install` completed.
- **Verification email not received:** if SMTP is not configured, use the verification link printed in the server console.
- **Cannot log in:** make sure the account email is verified.
- **Admin menu not visible:** confirm the account role is `admin` (set `ADMIN_EMAIL` before startup, or change role in Admin > Manage users).
