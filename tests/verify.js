'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const vm = require('vm');
const { loadEnv } = require('../lib/env');
const { createApp } = require('../server');

loadEnv();

async function run() {
  const rootDir = path.resolve(__dirname, '..');

  // 1. Static assertions: marquee removed, single Admin Portal link, no secrets/localStorage in frontend
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert(!indexHtml.includes('marquee-wrap') && !indexHtml.includes('id="marquee"'), 'Marquee must be removed from index.html');
  assert(!fs.readFileSync(path.join(rootDir, 'assets/style.css'), 'utf8').includes('.marquee-wrap'), 'Marquee CSS must be removed');
  assert(!fs.readFileSync(path.join(rootDir, 'assets/app.js'), 'utf8').includes("getElementById('marquee')"), 'Marquee JS must be removed');

  const publicPages = ['index.html', 'events.html', 'tracks.html', 'agenda.html', 'speakers.html', 'venue.html', 'about.html', 'register.html'];
  for (const page of publicPages) {
    const html = fs.readFileSync(path.join(rootDir, page), 'utf8');
    const matches = html.match(/href=["']\/admin-login["']/g) || [];
    assert.strictEqual(matches.length, 1, `${page} must have exactly 1 Admin Portal link (found ${matches.length})`);
    assert(!/href=["']\/?admin\.html["']/i.test(html), `${page} must not link directly to admin.html`);
    assert(!html.includes('localStorage'), `${page} must not use localStorage`);
    assert(!html.includes('Rungta@EventAdmin#2026'), `${page} must not expose admin password`);
  }

  const loginHtml = fs.readFileSync(path.join(rootDir, 'admin-login.html'), 'utf8');
  assert(!/href=["']\/admin-login["']/i.test(loginHtml) && !/<(?:a|button)[^>]*>[^<]*Admin Portal/i.test(loginHtml), 'admin-login.html must not contain an Admin Portal button');
  assert(!loginHtml.includes('Rungta@EventAdmin#2026'), 'admin-login.html must not expose admin password');

  // Syntax check all JS and inline scripts
  for (const jsFile of ['server.js', 'lib/db.js', 'lib/env.js', 'lib/pdf.js', 'lib/email-template.js', 'lib/mailer.js', 'assets/portal-api.js', 'assets/app.js']) {
    new vm.Script(fs.readFileSync(path.join(rootDir, jsFile), 'utf8'), { filename: jsFile });
  }
  for (const file of [...publicPages, 'admin-login.html', 'private/admin-dashboard.html']) {
    const html = fs.readFileSync(path.join(rootDir, file), 'utf8');
    const re = /<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    while ((m = re.exec(html)) !== null) {
      new vm.Script(m[1], { filename: file });
    }
  }
  console.log('✓ Static HTML, single Admin Portal link, no-marquee, and JS syntax checks passed');

  // 2. Integration tests against real SQLite DB
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rungta-test-'));
  const dbPath = path.join(tmpDir, 'test.db');

  process.env.ADMIN_EMAIL = 'admin@rungta.ac.in';
  process.env.ADMIN_PASSWORD = 'TestAdminPassword!2026';
  process.env.COORDINATOR_EMAIL = 'coordinator@rungta.ac.in';
  process.env.COORDINATOR_PASSWORD = 'TestCoordPassword!2026';
  process.env.SESSION_SECRET = 'test-session-secret-123';
  process.env.SMTP_PASS = '';

  let { server, store } = createApp({ rootDir, dbPath });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 2a. Unauthorized access blocked
    const unauthAdmin = await fetch(`${baseUrl}/admin`, { redirect: 'manual' });
    assert.strictEqual(unauthAdmin.status, 302);
    assert.strictEqual(unauthAdmin.headers.get('location'), '/admin-login');

    const unauthApi = await fetch(`${baseUrl}/api/admin/overview`);
    assert.strictEqual(unauthApi.status, 401);

    const sensitiveEnv = await fetch(`${baseUrl}/.env`);
    assert.strictEqual(sensitiveEnv.status, 404);

    const sensitivePrivate = await fetch(`${baseUrl}/private/admin-dashboard.html`);
    assert.strictEqual(sensitivePrivate.status, 404);

    // 2b. Public registration validation + creation + duplicate guard
    const badReg = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'aws-community-day-2026', fullName: 'A', email: 'not-an-email' })
    });
    assert.strictEqual(badReg.status, 400);

    const reg1Res = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'aws-community-day-2026',
        fullName: 'Aarav Deshmukh',
        email: 'aarav@rungta.ac.in',
        phone: '+91 98261 11001',
        rollNo: 'RU24CS014',
        department: 'CSE',
        college: 'Rungta University',
        yearOfStudy: '3rd year',
        track: 'Generative AI & Amazon Bedrock',
        notes: 'Interested in Bedrock lab'
      })
    });
    assert.strictEqual(reg1Res.status, 201);
    const reg1Json = await reg1Res.json();
    const reg1 = reg1Json.registration;
    assert(reg1.id.startsWith('RU-2026-'));
    assert.strictEqual(reg1.status, 'confirmed');
    assert(reg1Json.email && reg1Json.email.htmlBody.includes(reg1.id), 'Custom site-themed confirmation email must be generated');

    const previewRes = await fetch(`${baseUrl}/api/registrations/${encodeURIComponent(reg1.id)}/email-preview`);
    assert.strictEqual(previewRes.status, 200);
    const previewJson = await previewRes.json();
    assert(previewJson.email.html_body.includes('Rungta University'));

    const catalogRes = await fetch(`${baseUrl}/api/public/catalog`);
    const catalogJson = await catalogRes.json();
    assert(catalogJson.events.some(e => e.id === 'kiro-quest-2026'), 'Kiro Quest event must be present');
    assert(catalogJson.events.some(e => e.id === 'campus-treasure-hunt-2026'), 'Campus Treasure Hunt event must be present');

    // Duplicate email for same event blocked
    const dupRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'aws-community-day-2026',
        fullName: 'Aarav Deshmukh',
        email: 'AARAV@rungta.ac.in',
        phone: '+91 98261 11001',
        rollNo: 'RU24CS014',
        department: 'CSE',
        college: 'Rungta University',
        yearOfStudy: '3rd year',
        track: 'Serverless on AWS'
      })
    });
    assert.strictEqual(dupRes.status, 409);

    // Second registration for different event
    const reg2Res = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'rungta-hackfest-2026',
        fullName: 'Ishita Tiwari',
        email: 'ishita@rungta.ac.in',
        phone: '+91 98261 11002',
        rollNo: 'RU24AI032',
        department: 'CSE (AI & ML)',
        college: 'Rungta University',
        yearOfStudy: '2nd year',
        track: 'HealthTech & AI'
      })
    });
    assert.strictEqual(reg2Res.status, 201);
    const reg2 = (await reg2Res.json()).registration;

    // 2c. Restart server to verify SQLite persistence across restarts
    await new Promise(resolve => server.close(resolve));
    store.db.close();
    ({ server, store } = createApp({ rootDir, dbPath }));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const verifyRes = await fetch(`${baseUrl}/api/registrations/verify?q=${encodeURIComponent(reg1.id)}`);
    const verifyJson = await verifyRes.json();
    assert.strictEqual(verifyJson.matches.length, 1);
    assert.strictEqual(verifyJson.matches[0].fullName, 'Aarav Deshmukh');

    // 2d. Wrong password rejected
    const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@rungta.ac.in', password: 'wrong' })
    });
    assert.strictEqual(badLogin.status, 401);

    // 2e. Coordinator RBAC check (can check-in, cannot delete registration)
    const coordLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'coordinator@rungta.ac.in', password: 'TestCoordPassword!2026' })
    });
    assert.strictEqual(coordLogin.status, 200);
    const coordCookie = coordLogin.headers.get('set-cookie').split(';')[0];

    const coordDel = await fetch(`${baseUrl}/api/admin/registrations/${reg1.id}`, {
      method: 'DELETE',
      headers: { Cookie: coordCookie }
    });
    assert.strictEqual(coordDel.status, 403);

    // 2f. Super Admin login & full dashboard API verification
    const adminLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@rungta.ac.in', password: 'TestAdminPassword!2026' })
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminCookie = adminLogin.headers.get('set-cookie').split(';')[0];

    const dashPage = await fetch(`${baseUrl}/admin`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(dashPage.status, 200);
    const dashHtml = await dashPage.text();
    assert(dashHtml.includes('Dashboard Overview'));

    const ovRes = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: adminCookie } });
    const ov = await ovRes.json();
    assert.strictEqual(ov.kpis.totalRegistrations, 2);
    assert.strictEqual(ov.kpis.registrationsToday, 2);
    assert.strictEqual(ov.kpis.latestRegistration.id, reg2.id);

    // Search, filter, sort, pagination
    const listRes = await fetch(`${baseUrl}/api/admin/registrations?search=Aarav&sort=oldest&page=1&limit=1`, { headers: { Cookie: adminCookie } });
    const listData = await listRes.json();
    assert.strictEqual(listData.items.length, 1);
    assert.strictEqual(listData.items[0].id, reg1.id);

    // Status update + analytics + CSV export
    const patchRes = await fetch(`${baseUrl}/api/admin/registrations/${reg1.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ status: 'checked-in' })
    });
    assert.strictEqual(patchRes.status, 200);
    assert.strictEqual((await patchRes.json()).registration.status, 'checked-in');

    const analyticsRes = await fetch(`${baseUrl}/api/admin/analytics`, { headers: { Cookie: adminCookie } });
    const analytics = await analyticsRes.json();
    assert.strictEqual(analytics.dailyActivity.length, 14);
    assert(analytics.growthOverTime.length >= 1);

    const csvRes = await fetch(`${baseUrl}/api/admin/registrations/export`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert(csvText.includes('Registration ID,Full Name,Email,Phone Number'));
    assert(csvText.includes(reg1.id) && csvText.includes(reg2.id));

    // PDF, Excel (.xls), and JSON exports for registrations, events, and resources
    const pdfRes = await fetch(`${baseUrl}/api/admin/registrations/export?format=pdf`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(pdfRes.status, 200);
    assert.strictEqual(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    assert(pdfBytes.toString('latin1', 0, 8).startsWith('%PDF-1.4'));
    assert(pdfBytes.toString('latin1').includes('%%EOF'));

    const xlsRes = await fetch(`${baseUrl}/api/admin/registrations/export?format=xls`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(xlsRes.status, 200);
    assert((await xlsRes.text()).includes(reg1.id));

    const jsonRes = await fetch(`${baseUrl}/api/admin/registrations/export?format=json`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(jsonRes.status, 200);
    const jsonExport = await jsonRes.json();
    assert.strictEqual(jsonExport.total, 2);

    const evPdfRes = await fetch(`${baseUrl}/api/admin/events/export?format=pdf`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(evPdfRes.status, 200);
    assert.strictEqual(evPdfRes.headers.get('content-type'), 'application/pdf');

    const resPdfRes = await fetch(`${baseUrl}/api/admin/resources/export?format=pdf`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(resPdfRes.status, 200);
    assert.strictEqual(resPdfRes.headers.get('content-type'), 'application/pdf');

    // Demo autofill endpoint disabled by default, enabled only when flag is true
    delete process.env.ENABLE_DEMO_AUTOFILL;
    const demoOff = await fetch(`${baseUrl}/api/admin/demo-credentials`);
    assert.strictEqual(demoOff.status, 404);
    process.env.ENABLE_DEMO_AUTOFILL = 'true';
    const demoOn = await fetch(`${baseUrl}/api/admin/demo-credentials`);
    assert.strictEqual(demoOn.status, 200);
    assert((await demoOn.json()).accounts.length >= 1);

    // Logout invalidates session
    const logoutRes = await fetch(`${baseUrl}/api/admin/logout`, { method: 'POST', headers: { Cookie: adminCookie } });
    assert.strictEqual(logoutRes.status, 200);
    const afterLogout = await fetch(`${baseUrl}/api/admin/overview`, { headers: { Cookie: adminCookie } });
    assert.strictEqual(afterLogout.status, 401);

    console.log('✓ Full-stack SQLite persistence, RBAC auth, validation, search/filter/CSV, and analytics tests passed');
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
