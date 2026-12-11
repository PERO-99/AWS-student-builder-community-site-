# Rungta University Event Hub 🚀

Official full-stack campus event handling platform and authenticated Admin Dashboard for **Rungta University, Bhilai**. Built with Node.js (v24 built-in `node:sqlite`), relational SQLite persistence (`data/rungta_events.db`), server-side `HttpOnly` session authentication, and a clean dark UI.

---

## ✨ Features

- **Campus Event Portal (`index.html`, `events.html`, `tracks.html`, `agenda.html`, `speakers.html`, `venue.html`, `about.html`):**
  - Loads live campus events, tracks, speakers, venues, schedules, and announcements from SQLite via `/api/public/catalog`.
  - Digital Entry Pass verification (`/api/registrations/verify`) by Registration ID or email.
  - Single **Admin Portal** button placed exclusively in the main header/navbar across the public site.
- **Database-Backed Registration (`register.html`):**
  - 3-step registration wizard submitting to `POST /api/registrations`.
  - Server-side validation, duplicate `(event_id, email)` protection, automatic waitlist handling, unique Registration ID (`RU-2026-XXXXXX`), exact UTC/IST timestamps, `.ics` calendar export, and optional EmailJS notification.
- **Secure Admin Authentication (`admin-login.html` & `server.js`):**
  - Dedicated login page (`/admin-login`) backed by `scrypt` salted password hashing and `HttpOnly` database sessions (`admin_sessions`).
  - Role-based access (`super_admin` and `coordinator`), `302` redirect protection on `/admin`, `401`/`403` guards on `/api/admin/*`, and proper session logout.
- **SaaS Admin Dashboard (`private/admin-dashboard.html`):**
  - **Overview:** 6 live KPI cards (Total, Today, This Week, This Month, Latest Registration, Pending/Waitlisted), event seat utilization, and audit log.
  - **Registrations Table:** Search, date range filter, status/event filters, newest/oldest sort, pagination, slide-over full-detail drawer, status updates, deletion with confirmation dialog, and CSV export.
  - **Analytics:** Database-driven SVG charts for Registration Growth Over Time, 14-Day Daily Activity, Weekly/Monthly Trends, and Distribution by Status/Department.
  - **Resource Management:** Full CRUD for Campus Events, Speakers, Venues, and Public Notice Banner.

---

## 🚀 Setup & Running Locally

1. Copy `.env.example` to `.env` (already configured for local development) and update admin passwords/secrets as needed:
   ```bash
   cp .env.example .env
   ```
2. Start the server (Node.js `>= 22.5.0`, tested on `v24.18.0`):
   ```bash
   npm start
   ```
3. Open `http://localhost:3000` in your browser (`http://localhost:3000/admin-login` for the Admin Portal).

4. Run the automated verification suite:
   ```bash
   npm test
   ```
