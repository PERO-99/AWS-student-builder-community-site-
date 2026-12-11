'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadEnv } = require('./lib/env');
const { createDatabase } = require('./lib/db');
const { buildTablePdf } = require('./lib/pdf');
const { buildRegistrationEmail } = require('./lib/email-template');
const { sendViaSmtp } = require('./lib/mailer');

loadEnv();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const PUBLIC_FILES = new Set([
  'index.html',
  'events.html',
  'tracks.html',
  'agenda.html',
  'speakers.html',
  'venue.html',
  'about.html',
  'register.html',
  'schedule.html',
  'admin-login.html',
  'logo.png.jpg',
  'rungta-logo.webp'
]);

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Request payload too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function validateRegistrationPayload(body) {
  const errors = {};
  const eventId = String(body.eventId || '').trim();
  const fullName = String(body.fullName || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();
  const rollNo = String(body.rollNo || '').trim();
  const department = String(body.department || '').trim();
  const college = String(body.college || '').trim();
  const yearOfStudy = String(body.yearOfStudy || '').trim();
  const track = String(body.track || '').trim();
  const notes = String(body.notes || '').trim();

  if (!eventId) errors.eventId = 'Please select a campus event.';
  if (fullName.length < 2 || fullName.length > 120) errors.fullName = 'Full name must be between 2 and 120 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) errors.email = 'Please enter a valid email address.';
  if (phone && !/^[+\d\s()-]{7,20}$/.test(phone)) errors.phone = 'Enter a valid phone number (7–20 digits).';
  if (rollNo.length < 2 || rollNo.length > 40) errors.rollNo = 'Roll No / Enrollment ID is required.';
  if (department.length < 2 || department.length > 60) errors.department = 'Department / Branch is required.';
  if (college.length < 2 || college.length > 120) errors.college = 'College / University is required.';
  if (!yearOfStudy) errors.yearOfStudy = 'Year of study is required.';
  if (!track) errors.track = 'Please select a track or session.';
  if (notes.length > 500) errors.notes = 'Notes must be under 500 characters.';

  if (Object.keys(errors).length) {
    const err = new Error(Object.values(errors)[0]);
    err.statusCode = 400;
    err.fields = errors;
    throw err;
  }

  return { eventId, fullName, email, phone, rollNo, department, college, yearOfStudy, track, notes };
}

function csvCell(val) {
  const s = String(val === null || val === undefined ? '' : val);
  return '"' + s.replace(/"/g, '""') + '"';
}

function escHtmlCell(val) {
  return String(val === null || val === undefined ? '' : val)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildExcelHtml(title, headers, rows) {
  const ths = headers.map(h => `<th style="background:#0f172a;color:#ffffff;font-weight:bold;padding:6px;border:1px solid #cbd5e1;">${escHtmlCell(h)}</th>`).join('');
  const trs = rows.map(row =>
    '<tr>' + row.map(c => `<td style="padding:5px;border:1px solid #cbd5e1;">${escHtmlCell(c)}</td>`).join('') + '</tr>'
  ).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtmlCell(title)}</title></head><body><h3>${escHtmlCell(title)}</h3><table border="1" cellspacing="0" cellpadding="4"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></body></html>`;
}

function formatISTShort(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true
  }).format(d);
}

function createApp(options = {}) {
  const rootDir = options.rootDir || __dirname;
  const store = createDatabase(options.dbPath);
  const SESSION_COOKIE = 'rungta_admin_session';

  function getAuthAdmin(req) {
    const cookies = parseCookies(req);
    return store.getSessionAdmin(cookies[SESSION_COOKIE]);
  }

  function requireAdmin(req, res, allowedRoles = ['super_admin', 'coordinator']) {
    const admin = getAuthAdmin(req);
    if (!admin) {
      sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
      return null;
    }
    if (!allowedRoles.includes(admin.role)) {
      sendJson(res, 403, { error: 'Insufficient permissions for this action.' });
      return null;
    }
    return admin;
  }

  function serveFile(res, filePath, cacheControl = 'public, max-age=300') {
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN'
    });
    fs.createReadStream(filePath).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = decodeURIComponent(urlObj.pathname);
      const method = (req.method || 'GET').toUpperCase();

      // ===== API ROUTES =====
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, database: 'sqlite', timestamp: new Date().toISOString() });
      }

      if (pathname === '/api/public/catalog' && method === 'GET') {
        return sendJson(res, 200, store.getPublicCatalog());
      }

      if (pathname === '/api/registrations' && method === 'POST') {
        const body = await readJsonBody(req);
        const clean = validateRegistrationPayload(body);
        const registration = store.createRegistration(clean);
        const catalog = store.getPublicCatalog();
        const ev = catalog.events.find(e => e.id === registration.eventId) || null;
        const configuredFrom = (process.env.SMTP_FROM || process.env.SMTP_USER || 'ap2027286@gmail.com').trim();
        const emailPayload = buildRegistrationEmail({ registration, event: ev, fromEmail: configuredFrom });
        const smtpResult = await sendViaSmtp({
          to: registration.email,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html
        });
        store.recordEmailLog({
          registrationId: registration.id,
          recipientEmail: registration.email,
          subject: emailPayload.subject,
          htmlBody: emailPayload.html,
          deliveryStatus: smtpResult.status,
          deliveryChannel: smtpResult.channel,
          providerMessage: smtpResult.message
        });
        return sendJson(res, 201, {
          registration,
          email: {
            fromEmail: smtpResult.fromEmail || emailPayload.fromEmail || configuredFrom,
            subject: emailPayload.subject,
            htmlBody: emailPayload.html,
            deliveryStatus: smtpResult.status,
            deliveryChannel: smtpResult.channel,
            message: smtpResult.message
          }
        });
      }

      const emailPreviewMatch = pathname.match(/^\/api\/registrations\/([^/]+)\/email-preview$/);
      if (emailPreviewMatch && method === 'GET') {
        const regId = decodeURIComponent(emailPreviewMatch[1]);
        const log = store.getEmailLogByRegistrationId(regId);
        if (!log) return sendJson(res, 404, { error: 'Email preview not found for this registration.' });
        return sendJson(res, 200, {
          email: {
            ...log,
            from_email: (process.env.SMTP_FROM || process.env.SMTP_USER || 'ap2027286@gmail.com').trim()
          }
        });
      }

      const emailStatusMatch = pathname.match(/^\/api\/registrations\/([^/]+)\/email-status$/);
      if (emailStatusMatch && method === 'POST') {
        const regId = decodeURIComponent(emailStatusMatch[1]);
        const body = await readJsonBody(req);
        const existing = store.getEmailLogByRegistrationId(regId);
        if (!existing) return sendJson(res, 404, { error: 'Registration email log not found.' });
        if (body.deliveryStatus === 'sent' && existing.delivery_status !== 'sent') {
          store.recordEmailLog({
            registrationId: regId,
            recipientEmail: existing.recipient_email,
            subject: existing.subject,
            htmlBody: existing.html_body,
            deliveryStatus: 'sent',
            deliveryChannel: String(body.deliveryChannel || 'emailjs').slice(0, 40),
            providerMessage: String(body.providerMessage || 'Delivered via EmailJS').slice(0, 200)
          });
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/registrations/verify' && method === 'GET') {
        const q = urlObj.searchParams.get('q') || '';
        if (!q.trim()) return sendJson(res, 400, { error: 'Provide a Registration ID or Email address.' });
        const matches = store.verifyRegistration(q);
        return sendJson(res, 200, { matches });
      }

      // ===== ADMIN AUTH ROUTES =====
      if (pathname === '/api/admin/demo-credentials' && method === 'GET') {
        if (process.env.ENABLE_DEMO_AUTOFILL !== 'true') {
          return sendJson(res, 404, { enabled: false, accounts: [] });
        }
        const accounts = [
          {
            label: 'Super Admin',
            role: 'super_admin',
            email: process.env.ADMIN_EMAIL || 'admin@rungta.ac.in',
            password: process.env.ADMIN_PASSWORD || ''
          }
        ];
        if (process.env.COORDINATOR_EMAIL && process.env.COORDINATOR_PASSWORD) {
          accounts.push({
            label: 'Coordinator',
            role: 'coordinator',
            email: process.env.COORDINATOR_EMAIL,
            password: process.env.COORDINATOR_PASSWORD
          });
        }
        return sendJson(res, 200, { enabled: true, accounts });
      }

      if (pathname === '/api/admin/login' && method === 'POST') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim();
        const password = String(body.password || '');
        if (!email || !password) {
          return sendJson(res, 400, { error: 'Email and password are required.' });
        }
        const auth = store.authenticateAdmin(email, password);
        if (!auth) {
          return sendJson(res, 401, { error: 'Invalid administrator credentials.' });
        }
        const cookieVal = `${SESSION_COOKIE}=${encodeURIComponent(auth.rawToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`;
        return sendJson(res, 200, { admin: auth.admin, expiresAt: auth.expiresAt }, { 'Set-Cookie': cookieVal });
      }

      if (pathname === '/api/admin/logout' && method === 'POST') {
        const cookies = parseCookies(req);
        store.revokeSession(cookies[SESSION_COOKIE]);
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` }
        );
      }

      if (pathname === '/api/admin/me' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        return sendJson(res, 200, { admin });
      }

      // ===== PROTECTED ADMIN DATA ROUTES =====
      if (pathname === '/api/admin/overview' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        return sendJson(res, 200, store.getAdminOverview());
      }

      if (pathname === '/api/admin/analytics' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        return sendJson(res, 200, store.getAnalytics());
      }

      if (pathname === '/api/admin/registrations/export' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const format = String(urlObj.searchParams.get('format') || 'csv').toLowerCase();
        const filterOpts = {
          search: urlObj.searchParams.get('search') || '',
          status: urlObj.searchParams.get('status') || 'all',
          eventId: urlObj.searchParams.get('eventId') || 'all',
          dateFrom: urlObj.searchParams.get('dateFrom') || '',
          dateTo: urlObj.searchParams.get('dateTo') || '',
          sort: urlObj.searchParams.get('sort') || 'newest'
        };
        const rows = store.listAllFilteredRegistrationsForExport(filterOpts);
        const dateTag = store.toISTDate();

        if (format === 'pdf') {
          const pdfBuf = buildTablePdf({
            title: 'Rungta University Event Hub - Registrations Report',
            subtitle: `Generated: ${formatISTShort(new Date().toISOString())} IST  |  Filter Status: ${filterOpts.status}  |  Event: ${filterOpts.eventId}`,
            columns: [
              { label: 'Reg ID', width: 92, maxChars: 15 },
              { label: 'Full Name', width: 118, maxChars: 22 },
              { label: 'Email', width: 150, maxChars: 28 },
              { label: 'Phone', width: 92, maxChars: 16 },
              { label: 'Event', width: 148, maxChars: 28 },
              { label: 'Registered (IST)', width: 112, maxChars: 21 },
              { label: 'Status', width: 66, maxChars: 12 }
            ],
            rows: rows.map(r => [
              r.id,
              r.fullName,
              r.email,
              r.phone || '-',
              r.eventTitle,
              formatISTShort(r.registeredAt),
              String(r.status || '').toUpperCase()
            ])
          });
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="rungta-registrations-${dateTag}.pdf"`,
            'Content-Length': pdfBuf.length,
            'Cache-Control': 'no-store'
          });
          return res.end(pdfBuf);
        }

        if (format === 'json') {
          const jsonOut = JSON.stringify({
            exportedAt: new Date().toISOString(),
            exportedBy: admin.email,
            filters: filterOpts,
            total: rows.length,
            registrations: rows
          }, null, 2);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="rungta-registrations-${dateTag}.json"`,
            'Cache-Control': 'no-store'
          });
          return res.end(jsonOut);
        }

        const headers = [
          'Registration ID', 'Full Name', 'Email', 'Phone Number',
          'Roll No', 'Department', 'College', 'Year of Study',
          'Event', 'Track', 'Registration Date', 'Exact Timestamp (ISO)',
          'Status', 'Checked-In At', 'Notes'
        ];
        const tableRows = rows.map(r => [
          r.id, r.fullName, r.email, r.phone,
          r.rollNo, r.department, r.college, r.yearOfStudy,
          r.eventTitle, r.track, r.registeredDate, r.registeredAt,
          r.status, r.checkedInAt || '', r.notes || ''
        ]);

        if (format === 'xls' || format === 'excel') {
          const html = buildExcelHtml('Rungta University Registrations Report', headers, tableRows);
          res.writeHead(200, {
            'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
            'Content-Disposition': `attachment; filename="rungta-registrations-${dateTag}.xls"`,
            'Cache-Control': 'no-store'
          });
          return res.end(html);
        }

        const lines = [headers.join(','), ...tableRows.map(tr => tr.map(csvCell).join(','))];
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="rungta-registrations-${dateTag}.csv"`,
          'Cache-Control': 'no-store'
        });
        return res.end(lines.join('\r\n'));
      }

      if (pathname === '/api/admin/events/export' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const format = String(urlObj.searchParams.get('format') || 'pdf').toLowerCase();
        const events = store.getAdminOverview().events;
        const dateTag = store.toISTDate();

        if (format === 'pdf') {
          const pdfBuf = buildTablePdf({
            title: 'Rungta University Event Hub - Campus Events Directory',
            subtitle: `Generated: ${formatISTShort(new Date().toISOString())} IST  |  Exported by: ${admin.email}`,
            columns: [
              { label: 'Event Title', width: 185, maxChars: 34 },
              { label: 'Category', width: 76, maxChars: 13 },
              { label: 'Organizer', width: 135, maxChars: 24 },
              { label: 'Date', width: 108, maxChars: 20 },
              { label: 'Venue', width: 128, maxChars: 23 },
              { label: 'Seats', width: 78, maxChars: 14 },
              { label: 'Status', width: 68, maxChars: 12 }
            ],
            rows: events.map(e => [
              e.title, e.category, e.organizer, e.displayDate, e.venue,
              `${e.registeredCount}/${e.capacity}`, String(e.status).toUpperCase()
            ])
          });
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="rungta-events-${dateTag}.pdf"`,
            'Content-Length': pdfBuf.length,
            'Cache-Control': 'no-store'
          });
          return res.end(pdfBuf);
        }

        if (format === 'json') {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="rungta-events-${dateTag}.json"`,
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify({ exportedAt: new Date().toISOString(), total: events.length, events }, null, 2));
        }

        const headers = ['ID', 'Title', 'Category', 'Organizer', 'Date', 'Time', 'Venue', 'Registered', 'Capacity', 'Status'];
        const tableRows = events.map(e => [e.id, e.title, e.category, e.organizer, e.displayDate, e.time, e.venue, e.registeredCount, e.capacity, e.status]);
        if (format === 'xls' || format === 'excel') {
          res.writeHead(200, {
            'Content-Type': 'application/vnd.ms-excel; charset=utf-8',
            'Content-Disposition': `attachment; filename="rungta-events-${dateTag}.xls"`,
            'Cache-Control': 'no-store'
          });
          return res.end(buildExcelHtml('Rungta University Campus Events', headers, tableRows));
        }

        const lines = [headers.join(','), ...tableRows.map(tr => tr.map(csvCell).join(','))];
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="rungta-events-${dateTag}.csv"`,
          'Cache-Control': 'no-store'
        });
        return res.end(lines.join('\r\n'));
      }

      if (pathname === '/api/admin/resources/export' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const format = String(urlObj.searchParams.get('format') || 'pdf').toLowerCase();
        const catalog = store.getPublicCatalog();
        const dateTag = store.toISTDate();

        if (format === 'pdf') {
          const rows = [
            ...catalog.speakers.map(s => ['SPEAKER', s.name, `${s.role} (${s.org})`, s.eventId || '-', (s.tags || []).join(', ')]),
            ...catalog.venues.map(v => ['VENUE', v.name, `${v.block} (Cap: ${v.capacity})`, v.status, v.facilities])
          ];
          const pdfBuf = buildTablePdf({
            title: 'Rungta University - Speakers & Campus Venues Roster',
            subtitle: `Generated: ${formatISTShort(new Date().toISOString())} IST  |  Speakers: ${catalog.speakers.length}  |  Venues: ${catalog.venues.length}`,
            columns: [
              { label: 'Type', width: 70, maxChars: 10 },
              { label: 'Name', width: 155, maxChars: 28 },
              { label: 'Role / Location', width: 195, maxChars: 36 },
              { label: 'Event / Status', width: 130, maxChars: 24 },
              { label: 'Tags / Facilities', width: 228, maxChars: 42 }
            ],
            rows
          });
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="rungta-speakers-venues-${dateTag}.pdf"`,
            'Content-Length': pdfBuf.length,
            'Cache-Control': 'no-store'
          });
          return res.end(pdfBuf);
        }

        if (format === 'json') {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="rungta-speakers-venues-${dateTag}.json"`,
            'Cache-Control': 'no-store'
          });
          return res.end(JSON.stringify({ exportedAt: new Date().toISOString(), speakers: catalog.speakers, venues: catalog.venues }, null, 2));
        }

        const headers = ['Type', 'Name', 'Role/Block', 'Organization/Capacity', 'Details/Facilities'];
        const tableRows = [
          ...catalog.speakers.map(s => ['Speaker', s.name, s.role, s.org, s.bio]),
          ...catalog.venues.map(v => ['Venue', v.name, v.block, v.capacity, v.facilities])
        ];
        const lines = [headers.join(','), ...tableRows.map(tr => tr.map(csvCell).join(','))];
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="rungta-speakers-venues-${dateTag}.csv"`,
          'Cache-Control': 'no-store'
        });
        return res.end(lines.join('\r\n'));
      }

      if (pathname === '/api/admin/registrations' && method === 'GET') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const data = store.listRegistrations({
          search: urlObj.searchParams.get('search') || '',
          status: urlObj.searchParams.get('status') || 'all',
          eventId: urlObj.searchParams.get('eventId') || 'all',
          dateFrom: urlObj.searchParams.get('dateFrom') || '',
          dateTo: urlObj.searchParams.get('dateTo') || '',
          sort: urlObj.searchParams.get('sort') || 'newest',
          page: urlObj.searchParams.get('page') || 1,
          limit: urlObj.searchParams.get('limit') || 10
        });
        return sendJson(res, 200, data);
      }

      if (pathname === '/api/admin/registrations' && method === 'POST') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const body = await readJsonBody(req);
        const clean = validateRegistrationPayload(body);
        const registration = store.createRegistration({
          ...clean,
          status: body.status || 'checked-in',
          actor: admin.email
        });
        return sendJson(res, 201, { registration });
      }

      const regMatch = pathname.match(/^\/api\/admin\/registrations\/([^/]+)$/);
      if (regMatch) {
        const regId = decodeURIComponent(regMatch[1]);
        if (method === 'GET') {
          const admin = requireAdmin(req, res);
          if (!admin) return;
          const reg = store.getRegistrationById(regId);
          if (!reg) return sendJson(res, 404, { error: 'Registration not found.' });
          return sendJson(res, 200, { registration: reg });
        }
        if (method === 'PATCH') {
          const admin = requireAdmin(req, res);
          if (!admin) return;
          const body = await readJsonBody(req);
          const updated = store.updateRegistrationStatus(regId, body.status, admin.email);
          if (!updated) return sendJson(res, 404, { error: 'Registration not found.' });
          return sendJson(res, 200, { registration: updated });
        }
        if (method === 'DELETE') {
          const admin = requireAdmin(req, res, ['super_admin']);
          if (!admin) return;
          const ok = store.deleteRegistration(regId, admin.email);
          if (!ok) return sendJson(res, 404, { error: 'Registration not found.' });
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/admin/events' && method === 'POST') {
        const admin = requireAdmin(req, res, ['super_admin']);
        if (!admin) return;
        const body = await readJsonBody(req);
        if (!body.title || !body.date) {
          return sendJson(res, 400, { error: 'Event title and date are required.' });
        }
        const event = store.upsertEvent(body, admin.email);
        return sendJson(res, 200, { event });
      }

      const evMatch = pathname.match(/^\/api\/admin\/events\/([^/]+)$/);
      if (evMatch) {
        const evId = decodeURIComponent(evMatch[1]);
        if (method === 'PUT') {
          const admin = requireAdmin(req, res, ['super_admin']);
          if (!admin) return;
          const body = await readJsonBody(req);
          const event = store.upsertEvent({ ...body, id: evId }, admin.email);
          return sendJson(res, 200, { event });
        }
        if (method === 'DELETE') {
          const admin = requireAdmin(req, res, ['super_admin']);
          if (!admin) return;
          const ok = store.deleteEvent(evId, admin.email);
          if (!ok) return sendJson(res, 404, { error: 'Event not found.' });
          return sendJson(res, 200, { ok: true });
        }
      }

      if (pathname === '/api/admin/speakers' && method === 'POST') {
        const admin = requireAdmin(req, res, ['super_admin']);
        if (!admin) return;
        const body = await readJsonBody(req);
        if (!body.name || !body.role) return sendJson(res, 400, { error: 'Speaker name and role are required.' });
        return sendJson(res, 200, { speaker: store.upsertSpeaker(body, admin.email) });
      }

      const spMatch = pathname.match(/^\/api\/admin\/speakers\/([^/]+)$/);
      if (spMatch && method === 'DELETE') {
        const admin = requireAdmin(req, res, ['super_admin']);
        if (!admin) return;
        const ok = store.deleteSpeaker(decodeURIComponent(spMatch[1]), admin.email);
        return ok ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: 'Speaker not found.' });
      }

      if (pathname === '/api/admin/venues' && method === 'POST') {
        const admin = requireAdmin(req, res, ['super_admin']);
        if (!admin) return;
        const body = await readJsonBody(req);
        if (!body.name || !body.block) return sendJson(res, 400, { error: 'Venue name and block are required.' });
        return sendJson(res, 200, { venue: store.upsertVenue(body, admin.email) });
      }

      const vnMatch = pathname.match(/^\/api\/admin\/venues\/([^/]+)$/);
      if (vnMatch && method === 'DELETE') {
        const admin = requireAdmin(req, res, ['super_admin']);
        if (!admin) return;
        const ok = store.deleteVenue(decodeURIComponent(vnMatch[1]), admin.email);
        return ok ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: 'Venue not found.' });
      }

      if (pathname === '/api/admin/announcement' && method === 'PUT') {
        const admin = requireAdmin(req, res, ['super_admin']);
        if (!admin) return;
        const body = await readJsonBody(req);
        return sendJson(res, 200, { announcement: store.updateAnnouncement(body, admin.email) });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'API route not found.' });
      }

      // ===== PROTECTED ADMIN PAGE ROUTES =====
      if (pathname === '/admin-login' || pathname === '/admin-login.html') {
        const admin = getAuthAdmin(req);
        if (admin) {
          res.writeHead(302, { Location: '/admin', 'Cache-Control': 'no-store' });
          return res.end();
        }
        return serveFile(res, path.join(rootDir, 'admin-login.html'), 'no-store');
      }

      if (pathname === '/admin' || pathname === '/admin.html' || pathname.startsWith('/admin/')) {
        const admin = getAuthAdmin(req);
        if (!admin) {
          res.writeHead(302, { Location: '/admin-login', 'Cache-Control': 'no-store' });
          return res.end();
        }
        return serveFile(res, path.join(rootDir, 'private', 'admin-dashboard.html'), 'no-store, no-cache, must-revalidate, private');
      }

      // ===== PUBLIC STATIC FILES (STRICT ALLOWLIST) =====
      let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (!rel.includes('.') && PUBLIC_FILES.has(rel + '.html')) {
        rel += '.html';
      }

      if (PUBLIC_FILES.has(rel)) {
        return serveFile(res, path.join(rootDir, rel), 'no-cache');
      }

      if (rel.startsWith('assets/')) {
        const resolved = path.resolve(rootDir, rel);
        const assetsRoot = path.resolve(rootDir, 'assets');
        if (resolved.startsWith(assetsRoot + path.sep)) {
          return serveFile(res, resolved, 'no-cache');
        }
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    } catch (err) {
      const code = err.statusCode || 500;
      if (req.url && req.url.startsWith('/api/')) {
        return sendJson(res, code, { error: err.message || 'Internal server error', fields: err.fields });
      }
      res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(err.message || 'Internal server error');
    }
  });

  return { server, store };
}

if (require.main === module) {
  const port = parseInt(process.env.PORT, 10) || 3000;
  const { server, store } = createApp();
  server.listen(port, () => {
    console.log(`Rungta Event Hub server listening on http://localhost:${port}`);
    console.log(`SQLite database: ${store.dbPath}`);
  });
}

module.exports = { createApp };
