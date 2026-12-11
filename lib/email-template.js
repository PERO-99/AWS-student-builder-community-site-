'use strict';

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatIST(isoStr) {
  const d = new Date(isoStr || Date.now());
  if (Number.isNaN(d.getTime())) return String(isoStr || '');
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).format(d) + ' IST';
}

/**
 * Renders a dark, custom-built HTML confirmation pass and plain-text fallback
 * branded for AWS Student Builders Group · Rungta University and sent from ap2027286@gmail.com.
 */
function buildRegistrationEmail({ registration, event, fromEmail }) {
  const r = registration;
  const ev = event || {};
  const senderEmail = (fromEmail || process.env.SMTP_FROM || 'ap2027286@gmail.com').trim();
  const timestampStr = formatIST(r.registeredAt);
  const statusUpper = String(r.status || 'confirmed').toUpperCase();
  const statusColor = r.status === 'waitlisted' ? '#FBBF24' : '#34D399';
  const subject = `[${r.id}] Pass Confirmed: ${r.eventTitle} — AWS Student Builders Group · Rungta University`;

  const text = [
    `AWS Student Builders Group · Rungta University Event Hub`,
    `Confirmation Pass Dispatched From: ${senderEmail}`,
    ``,
    `Hello ${r.fullName},`,
    `Your seat registration has been confirmed and recorded in the Rungta University database.`,
    ``,
    `Registration ID : ${r.id}`,
    `Status          : ${statusUpper}`,
    `Event           : ${r.eventTitle}`,
    `Track           : ${r.track}`,
    `Date & Time     : ${ev.displayDate || 'TBA'} · ${ev.time || ''}`,
    `Venue           : ${ev.venue || 'Rungta University, Bhilai'}`,
    `Roll No / Dept  : ${r.rollNo} · ${r.department}`,
    `College / Year  : ${r.college} (${r.yearOfStudy})`,
    `Phone           : ${r.phone || 'Not provided'}`,
    `Registered At   : ${timestampStr}`,
    ``,
    `Check-In Guidelines:`,
    `1. Bring your College ID Card / Govt Photo ID.`,
    `2. Show Registration ID ${r.id} at the venue verification desk.`,
    `3. Arrive 20 minutes before session start.`,
    ``,
    `Questions or updates? Reply directly to ${senderEmail}.`,
    `AWS Student Builders Group · Rungta University, Kohka-Kurud Road, Bhilai, CG 490024`
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#ffffff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0b0f17;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#161b22;border:1px solid #2b3545;border-radius:8px;overflow:hidden;">
          <!-- Header Lockup -->
          <tr>
            <td style="padding:22px 26px;background-color:#11161d;border-bottom:1px solid #2b3545;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td valign="middle">
                    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td valign="middle" style="padding-right:12px;">
                          <div style="width:38px;height:38px;border-radius:8px;background-color:#161b22;border:2px solid #4db5ff;text-align:center;line-height:36px;font-family:'Courier New',monospace;font-weight:700;font-size:13px;color:#4db5ff;">&lt;/&gt;</div>
                        </td>
                        <td valign="middle">
                          <div style="font-family:'Courier New',monospace;font-size:15px;font-weight:700;color:#ffffff;letter-spacing:0.3px;">AWS Student Builders Group</div>
                          <div style="font-family:'Courier New',monospace;font-size:10px;color:#FF9900;text-transform:uppercase;letter-spacing:1px;margin-top:2px;">Rungta University · Bhilai</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:5px 11px;border:1px solid ${statusColor};border-radius:4px;font-family:'Courier New',monospace;font-size:11px;font-weight:700;color:${statusColor};letter-spacing:0.8px;">${esc(statusUpper)}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Official Sender Bar -->
          <tr>
            <td style="padding:10px 26px;background-color:#1c222b;border-bottom:1px solid #2b3545;font-family:'Courier New',monospace;font-size:11px;color:#9ba3ae;">
              From: <strong style="color:#4db5ff;">${esc(senderEmail)}</strong> &nbsp;·&nbsp; Official Event Registration Pass
            </td>
          </tr>

          <!-- Greeting & Event Title -->
          <tr>
            <td style="padding:26px 26px 18px 26px;">
              <div style="font-family:'Courier New',monospace;font-size:11px;color:#4db5ff;text-transform:uppercase;letter-spacing:1.2px;margin-bottom:8px;">Digital Entry Pass Issued</div>
              <h1 style="margin:0 0 10px 0;font-family:'Courier New',monospace;font-size:21px;line-height:1.3;color:#ffffff;font-weight:700;">${esc(r.eventTitle)}</h1>
              <p style="margin:0;font-size:14px;line-height:1.65;color:#cbd5e1;">Hello <strong style="color:#ffffff;">${esc(r.fullName)}</strong>, your seat is confirmed in the Rungta University database. Present your Registration ID below at the venue entry desk.</p>
            </td>
          </tr>

          <!-- Pass Code Highlight Box -->
          <tr>
            <td style="padding:0 26px 20px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#11161d;border:1px dashed #4db5ff;border-radius:6px;">
                <tr>
                  <td style="padding:16px 18px;">
                    <div style="font-family:'Courier New',monospace;font-size:10px;color:#9ba3ae;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px;">Registration Pass ID</div>
                    <div style="font-family:'Courier New',monospace;font-size:22px;font-weight:700;color:#4db5ff;letter-spacing:1.4px;">${esc(r.id)}</div>
                  </td>
                  <td align="right" valign="middle" style="padding:16px 18px;">
                    <div style="font-family:'Courier New',monospace;font-size:10px;color:#9ba3ae;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px;">Selected Track</div>
                    <div style="font-family:'Courier New',monospace;font-size:12px;font-weight:700;color:#FF9900;">${esc(r.track)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Details Table -->
          <tr>
            <td style="padding:0 26px 20px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;font-size:13px;">
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;width:38%;">Event Date &amp; Time</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;font-weight:600;text-align:right;">${esc(ev.displayDate || 'TBA')} · ${esc(ev.time || '')}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">Campus Venue</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;font-weight:600;text-align:right;">${esc(ev.venue || 'Rungta University, Bhilai')}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">Participant Name</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;text-align:right;">${esc(r.fullName)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">Registered Email</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;text-align:right;">${esc(r.email)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">Phone Number</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;font-family:'Courier New',monospace;text-align:right;">${esc(r.phone || 'Not provided')}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">Roll No &amp; Dept</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;text-align:right;">${esc(r.rollNo)} · ${esc(r.department)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">College &amp; Year</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#ffffff;text-align:right;">${esc(r.college)} (${esc(r.yearOfStudy)})</td>
                </tr>${r.notes ? `
                <tr>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#9ba3ae;">Notes</td>
                  <td style="padding:10px 0;border-bottom:1px solid #242d3a;color:#cbd5e1;text-align:right;">${esc(r.notes)}</td>
                </tr>` : ''}
                <tr>
                  <td style="padding:10px 0;color:#9ba3ae;">Submitted At</td>
                  <td style="padding:10px 0;color:#4db5ff;font-family:'Courier New',monospace;font-size:12px;text-align:right;">${esc(timestampStr)}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Check-In Checklist -->
          <tr>
            <td style="padding:0 26px 24px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#1c222b;border:1px solid #2b3545;border-radius:6px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-family:'Courier New',monospace;font-size:11px;font-weight:700;color:#FF9900;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:6px;">Campus Check-In Checklist</div>
                    <div style="font-size:12px;color:#cbd5e1;line-height:1.7;">
                      &#9656; Carry your valid Student ID Card along with this confirmation pass.<br>
                      &#9656; Show Registration ID <strong style="color:#4db5ff;font-family:'Courier New',monospace;">${esc(r.id)}</strong> at the registration desk.<br>
                      &#9656; Arrive at <strong style="color:#ffffff;">${esc(ev.venue || 'the venue')}</strong> at least 20 minutes before start time.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 26px;background-color:#11161d;border-top:1px solid #2b3545;font-size:11px;color:#9ba3ae;line-height:1.65;">
              Hosted by <strong style="color:#ffffff;">${esc(ev.organizer || 'AWS Student Builders Group')}</strong> · Rungta University, Kohka-Kurud Road, Bhilai, CG 490024.<br>
              Need help or seat changes? Reply to <a href="mailto:${esc(senderEmail)}" style="color:#4db5ff;text-decoration:none;">${esc(senderEmail)}</a>.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html, fromEmail: senderEmail };
}

module.exports = { buildRegistrationEmail };
