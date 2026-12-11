'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Loads environment variables from a local .env file without overriding existing process.env keys.
 */
function loadEnv(envPath) {
  const target = envPath || path.join(process.cwd(), '.env');
  if (!fs.existsSync(target)) return;
  const lines = fs.readFileSync(target, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

module.exports = { loadEnv };
