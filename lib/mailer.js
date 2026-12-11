'use strict';

const net = require('net');
const tls = require('tls');

/**
 * Lightweight zero-dependency SMTP client supporting implicit TLS (465) and STARTTLS (587)
 * with AUTH LOGIN when SMTP_HOST, SMTP_USER, and SMTP_PASS are configured in .env.
 */
function encodeBase64(str) {
  return Buffer.from(String(str), 'utf8').toString('base64');
}

function createLineReader(socket) {
  let buffer = '';
  const lineQueue = [];
  const waiters = [];
  let closedErr = null;

  function failAll(err) {
    closedErr = err;
    while (waiters.length) {
      waiters.shift().reject(err);
    }
  }

  socket.on('data', chunk => {
    buffer += chunk.toString('utf8');
    while (true) {
      const idx = buffer.indexOf('\r\n');
      if (idx === -1) break;
      const line = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      if (waiters.length) {
        waiters.shift().resolve(line);
      } else {
        lineQueue.push(line);
      }
    }
  });

  socket.on('error', err => failAll(err));
  socket.on('timeout', () => {
    const err = new Error('SMTP connection timed out');
    socket.destroy(err);
    failAll(err);
  });
  socket.on('close', () => failAll(new Error('SMTP socket closed unexpectedly')));

  function nextLine() {
    if (lineQueue.length) {
      return Promise.resolve(lineQueue.shift());
    }
    if (closedErr) {
      return Promise.reject(closedErr);
    }
    return new Promise((resolve, reject) => {
      waiters.push({ resolve, reject });
    });
  }

  async function readResponse() {
    const lines = [];
    while (true) {
      const line = await nextLine();
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        return { code: parseInt(line.slice(0, 3), 10), text: lines.join('\n') };
      }
    }
  }

  return { readResponse };
}

async function runSmtpSession({ sock, from, fromName, user, pass, to, subject, text, html, host, isStartTls }) {
  let activeSock = sock;
  activeSock.setTimeout(10000);
  let reader = createLineReader(activeSock);

  const sendCmd = async (cmd, expectedCodes) => {
    activeSock.write(cmd + '\r\n');
    const res = await reader.readResponse();
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error on "${cmd.split(' ')[0]}": ${res.code} ${res.text}`);
    }
    return res;
  };

  const greeting = await reader.readResponse();
  if (greeting.code !== 220) throw new Error(`SMTP greeting failed: ${greeting.text}`);

  await sendCmd('EHLO rungta.ac.in', [250]);

  if (isStartTls) {
    await sendCmd('STARTTLS', [220]);
    activeSock = tls.connect({ socket: activeSock, servername: host });
    activeSock.setTimeout(10000);
    reader = createLineReader(activeSock);
    await sendCmd('EHLO rungta.ac.in', [250]);
  }

  await sendCmd('AUTH LOGIN', [334]);
  await sendCmd(encodeBase64(user), [334]);
  await sendCmd(encodeBase64(pass), [235]);
  await sendCmd(`MAIL FROM:<${from}>`, [250]);
  await sendCmd(`RCPT TO:<${to}>`, [250, 251]);
  await sendCmd('DATA', [354]);

  const boundary = '----RungtaEventBoundary_' + Date.now();
  const mime = buildMimePayload({ from, fromName, to, subject, text, html, boundary });
  await sendCmd(mime + '\r\n.', [250]);

  try { await sendCmd('QUIT', [221]); } catch {}
  try { activeSock.end(); activeSock.destroy(); } catch {}
}

async function sendViaSmtp({ to, subject, text, html }) {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = (process.env.SMTP_USER || 'ap2027286@gmail.com').trim();
  const pass = (process.env.SMTP_PASS || '').replace(/\s+/g, '').trim();
  const from = (process.env.SMTP_FROM || user || 'ap2027286@gmail.com').trim();
  const fromName = (process.env.SMTP_FROM_NAME || 'AWS Student Builders Group').trim();

  if (!host || !user || !pass) {
    return {
      sent: false,
      status: 'queued_smtp_unconfigured',
      channel: 'html_template_logged',
      fromEmail: from,
      message: `Custom confirmation email prepared from ${from}; configure Gmail App Password in SMTP_PASS (.env) for live inbox delivery.`
    };
  }

  const secure = port === 465 || process.env.SMTP_SECURE === 'true';
  const sock = secure
    ? tls.connect({ host, port, servername: host })
    : net.connect({ host, port });

  try {
    await runSmtpSession({
      sock,
      from,
      fromName,
      user,
      pass,
      to,
      subject,
      text,
      html,
      host,
      isStartTls: !secure
    });

    return {
      sent: true,
      status: 'sent',
      channel: 'smtp',
      fromEmail: from,
      message: `Confirmation email delivered from ${from} via SMTP (${host}) to ${to}`
    };
  } catch (err) {
    try { sock.destroy(); } catch {}
    return {
      sent: false,
      status: 'failed',
      channel: 'smtp',
      fromEmail: from,
      message: err.message || 'SMTP delivery failed'
    };
  }
}

function buildMimePayload({ from, fromName = 'AWS Student Builders Group', to, subject, text, html, boundary }) {
  const safeBody = s => String(s).replace(/^\./gm, '..');
  const encodedSubject = `=?UTF-8?B?${encodeBase64(subject)}?=`;
  return [
    `From: ${fromName} <${from}>`,
    `Reply-To: ${from}`,
    `Sender: <${from}>`,
    `To: <${to}>`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    safeBody(text),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    safeBody(html),
    '',
    `--${boundary}--`
  ].join('\r\n');
}

module.exports = { sendViaSmtp };
