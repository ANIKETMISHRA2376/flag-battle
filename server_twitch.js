// Twitch IRC Chat Reader + WebSocket Bridge
// Reads Twitch chat messages and sends matched country codes
// to the React game via WebSocket.
//
// Usage:
//   1. Set channels using name or link in TWITCH_CHANNEL_INPUTS
//      examples: "shroud", "#shroud", "https://twitch.tv/shroud"
//   2. Optional: set TWITCH_OAUTH_TOKEN and TWITCH_NICK env vars
//      (anonymous works, authenticated is more reliable)
//   3. npm run dev
//   4. npm run chat:twitch

const tls = require('tls');
const { WebSocketServer } = require('ws');

// ======================================================
// CONFIGURATION
// ======================================================
const TWITCH_CHANNEL_INPUTS = ['https://www.twitch.tv/brainroot_8'];
const WS_PORT = 8766;
const COOLDOWN_MS = 0; // 0 = instant respawn

// Optional auth (recommended for higher reliability):
//   set TWITCH_OAUTH_TOKEN="oauth:xxxxxxxx"
//   set TWITCH_NICK="your_bot_or_account_name"
// If omitted, script connects anonymously.
const TWITCH_OAUTH_TOKEN = process.env.TWITCH_OAUTH_TOKEN || 'SCHMOOPIIE';
const TWITCH_NICK = process.env.TWITCH_NICK || `justinfan${Math.floor(Math.random() * 80000 + 10000)}`;

// ======================================================
// Flag lookup tables (match your game list)
// ======================================================
const FLAGS = [
  { code: 'AF', name: 'Afghanistan' }, { code: 'AL', name: 'Albania' },
  { code: 'DZ', name: 'Algeria' }, { code: 'AR', name: 'Argentina' },
  { code: 'AM', name: 'Armenia' }, { code: 'AU', name: 'Australia' },
  { code: 'AT', name: 'Austria' }, { code: 'AZ', name: 'Azerbaijan' },
  { code: 'BH', name: 'Bahrain' }, { code: 'BD', name: 'Bangladesh' },
  { code: 'BY', name: 'Belarus' }, { code: 'BE', name: 'Belgium' },
  { code: 'BZ', name: 'Belize' }, { code: 'BJ', name: 'Benin' },
  { code: 'BO', name: 'Bolivia' }, { code: 'BR', name: 'Brazil' },
  { code: 'BG', name: 'Bulgaria' }, { code: 'KH', name: 'Cambodia' },
  { code: 'CM', name: 'Cameroon' }, { code: 'CA', name: 'Canada' },
  { code: 'CL', name: 'Chile' }, { code: 'CN', name: 'China' },
  { code: 'CO', name: 'Colombia' }, { code: 'CR', name: 'Costa Rica' },
  { code: 'HR', name: 'Croatia' }, { code: 'CU', name: 'Cuba' },
  { code: 'CZ', name: 'Czechia' }, { code: 'DK', name: 'Denmark' },
  { code: 'EC', name: 'Ecuador' }, { code: 'EG', name: 'Egypt' },
  { code: 'FI', name: 'Finland' }, { code: 'FR', name: 'France' },
  { code: 'GE', name: 'Georgia' }, { code: 'DE', name: 'Germany' },
  { code: 'GH', name: 'Ghana' }, { code: 'GR', name: 'Greece' },
  { code: 'GT', name: 'Guatemala' }, { code: 'HN', name: 'Honduras' },
  { code: 'HU', name: 'Hungary' }, { code: 'IS', name: 'Iceland' },
  { code: 'IN', name: 'India' }, { code: 'ID', name: 'Indonesia' },
  { code: 'IR', name: 'Iran' }, { code: 'IQ', name: 'Iraq' },
  { code: 'IE', name: 'Ireland' }, { code: 'IL', name: 'Israel' },
  { code: 'IT', name: 'Italy' }, { code: 'JM', name: 'Jamaica' },
  { code: 'JP', name: 'Japan' }, { code: 'JO', name: 'Jordan' },
  { code: 'KZ', name: 'Kazakhstan' }, { code: 'KE', name: 'Kenya' },
  { code: 'KP', name: 'North Korea' }, { code: 'KR', name: 'South Korea' },
  { code: 'KW', name: 'Kuwait' }, { code: 'LA', name: 'Laos' },
  { code: 'LB', name: 'Lebanon' }, { code: 'LY', name: 'Libya' },
  { code: 'MY', name: 'Malaysia' }, { code: 'MX', name: 'Mexico' },
  { code: 'MA', name: 'Morocco' }, { code: 'MM', name: 'Myanmar' },
  { code: 'NP', name: 'Nepal' }, { code: 'NL', name: 'Netherlands' },
  { code: 'NZ', name: 'New Zealand' }, { code: 'NG', name: 'Nigeria' },
  { code: 'NO', name: 'Norway' }, { code: 'OM', name: 'Oman' },
  { code: 'PK', name: 'Pakistan' }, { code: 'PA', name: 'Panama' },
  { code: 'PY', name: 'Paraguay' }, { code: 'PE', name: 'Peru' },
  { code: 'PH', name: 'Philippines' }, { code: 'PL', name: 'Poland' },
  { code: 'PT', name: 'Portugal' }, { code: 'QA', name: 'Qatar' },
  { code: 'RO', name: 'Romania' }, { code: 'RU', name: 'Russia' },
  { code: 'SA', name: 'Saudi Arabia' }, { code: 'SN', name: 'Senegal' },
  { code: 'RS', name: 'Serbia' }, { code: 'SG', name: 'Singapore' },
  { code: 'SK', name: 'Slovakia' }, { code: 'ZA', name: 'South Africa' },
  { code: 'ES', name: 'Spain' }, { code: 'LK', name: 'Sri Lanka' },
  { code: 'SE', name: 'Sweden' }, { code: 'CH', name: 'Switzerland' },
  { code: 'SY', name: 'Syria' }, { code: 'TW', name: 'Taiwan' },
  { code: 'TH', name: 'Thailand' }, { code: 'TN', name: 'Tunisia' },
  { code: 'TR', name: 'Turkey' }, { code: 'TM', name: 'Turkmenistan' },
  { code: 'UA', name: 'Ukraine' }, { code: 'AE', name: 'UAE' },
  { code: 'GB', name: 'United Kingdom' }, { code: 'US', name: 'United States' },
  { code: 'UY', name: 'Uruguay' }, { code: 'VE', name: 'Venezuela' },
  { code: 'VN', name: 'Vietnam' }, { code: 'GM', name: 'Gambia' },
  { code: 'TD', name: 'Chad' }, { code: 'TG', name: 'Togo' },
  { code: 'ZW', name: 'Zimbabwe' }, { code: 'UG', name: 'Uganda' },
  { code: 'ML', name: 'Mali' }, { code: 'ET', name: 'Ethiopia' },
  { code: 'TZ', name: 'Tanzania' }, { code: 'MZ', name: 'Mozambique' },
  { code: 'MG', name: 'Madagascar' }, { code: 'DO', name: 'Dominican Republic' },
  { code: 'HT', name: 'Haiti' }, { code: 'SV', name: 'El Salvador' },
  { code: 'NI', name: 'Nicaragua' }, { code: 'SD', name: 'Sudan' },
  { code: 'LR', name: 'Liberia' }, { code: 'SL', name: 'Sierra Leone' },
  { code: 'GN', name: 'Guinea' }, { code: 'CI', name: 'Ivory Coast' },
  { code: 'NE', name: 'Niger' }, { code: 'BF', name: 'Burkina Faso' },
  { code: 'RW', name: 'Rwanda' }, { code: 'CD', name: 'DR Congo' },
  { code: 'AO', name: 'Angola' }, { code: 'ZM', name: 'Zambia' },
  { code: 'MW', name: 'Malawi' }, { code: 'NA', name: 'Namibia' },
  { code: 'BW', name: 'Botswana' }, { code: 'FJ', name: 'Fiji' },
  { code: 'PG', name: 'Papua New Guinea' }, { code: 'CY', name: 'Cyprus' },
  { code: 'LU', name: 'Luxembourg' }, { code: 'LT', name: 'Lithuania' },
  { code: 'LV', name: 'Latvia' }, { code: 'EE', name: 'Estonia' },
  { code: 'BA', name: 'Bosnia' }, { code: 'ME', name: 'Montenegro' },
  { code: 'MK', name: 'N. Macedonia' }, { code: 'MD', name: 'Moldova' },
  { code: 'UZ', name: 'Uzbekistan' }, { code: 'KG', name: 'Kyrgyzstan' },
  { code: 'TJ', name: 'Tajikistan' }, { code: 'MN', name: 'Mongolia' },
  { code: 'AD', name: 'Andorra' }, { code: 'AG', name: 'Antigua and Barbuda' },
  { code: 'BS', name: 'Bahamas' }, { code: 'BB', name: 'Barbados' },
  { code: 'BT', name: 'Bhutan' }, { code: 'BI', name: 'Burundi' },
  { code: 'BN', name: 'Brunei' }, { code: 'CV', name: 'Cape Verde' },
  { code: 'CF', name: 'Central African Republic' }, { code: 'KM', name: 'Comoros' },
  { code: 'CG', name: 'Congo Republic' }, { code: 'DJ', name: 'Djibouti' },
  { code: 'DM', name: 'Dominica' }, { code: 'GQ', name: 'Equatorial Guinea' },
  { code: 'ER', name: 'Eritrea' }, { code: 'SZ', name: 'Eswatini' },
  { code: 'GA', name: 'Gabon' }, { code: 'GD', name: 'Grenada' },
  { code: 'GW', name: 'Guinea-Bissau' }, { code: 'GY', name: 'Guyana' },
  { code: 'KI', name: 'Kiribati' }, { code: 'LS', name: 'Lesotho' },
  { code: 'LI', name: 'Liechtenstein' }, { code: 'MV', name: 'Maldives' },
  { code: 'MT', name: 'Malta' }, { code: 'MH', name: 'Marshall Islands' },
  { code: 'MR', name: 'Mauritania' }, { code: 'MU', name: 'Mauritius' },
  { code: 'FM', name: 'Micronesia' }, { code: 'MC', name: 'Monaco' },
  { code: 'NR', name: 'Nauru' }, { code: 'PW', name: 'Palau' },
  { code: 'SC', name: 'Seychelles' }, { code: 'SM', name: 'San Marino' },
  { code: 'ST', name: 'Sao Tome and Principe' }, { code: 'SI', name: 'Slovenia' },
  { code: 'SB', name: 'Solomon Islands' }, { code: 'SO', name: 'Somalia' },
  { code: 'SS', name: 'South Sudan' }, { code: 'SR', name: 'Suriname' },
  { code: 'KN', name: 'Saint Kitts and Nevis' }, { code: 'LC', name: 'Saint Lucia' },
  { code: 'VC', name: 'Saint Vincent' }, { code: 'WS', name: 'Samoa' },
  { code: 'TL', name: 'Timor-Leste' }, { code: 'TO', name: 'Tonga' },
  { code: 'TT', name: 'Trinidad and Tobago' }, { code: 'TV', name: 'Tuvalu' },
  { code: 'VU', name: 'Vanuatu' }, { code: 'YE', name: 'Yemen' },
  { code: 'PS', name: 'Palestine' }, { code: 'XK', name: 'Kosovo' },
];

const codeSet = new Set(FLAGS.map((f) => f.code.toUpperCase()));
const nameLower = {};
FLAGS.forEach((f) => { nameLower[f.name.toLowerCase()] = f.code; });

function emojiToCode(text) {
  const matches = [];
  const re = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;
  let m;

  while ((m = re.exec(text)) !== null) {
    const pts = [...m[0]];
    if (pts.length === 2) {
      const a = pts[0].codePointAt(0) - 0x1F1E6 + 65;
      const b = pts[1].codePointAt(0) - 0x1F1E6 + 65;
      const code = String.fromCharCode(a) + String.fromCharCode(b);
      if (codeSet.has(code)) matches.push(code);
    }
  }

  return matches;
}

function parseMessage(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return [];

  const results = new Set();
  const upper = trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();

  if (upper.length === 2 && codeSet.has(upper)) {
    results.add(upper);
  }

  if (nameLower[lower]) {
    results.add(nameLower[lower]);
  }

  for (const [name, code] of Object.entries(nameLower)) {
    if (lower.includes(name)) {
      results.add(code);
    }
  }

  for (const code of emojiToCode(trimmed)) {
    results.add(code);
  }

  return [...results];
}

// ======================================================
// Cooldown tracker
// ======================================================
const viewerCooldowns = new Map();

function isOnCooldown(viewerId) {
  if (COOLDOWN_MS <= 0) return false;
  const last = viewerCooldowns.get(viewerId);
  if (!last) return false;
  return Date.now() - last < COOLDOWN_MS;
}

function setCooldown(viewerId) {
  if (COOLDOWN_MS <= 0) return;
  viewerCooldowns.set(viewerId, Date.now());
}

setInterval(() => {
  if (COOLDOWN_MS <= 0) {
    viewerCooldowns.clear();
    return;
  }

  const cutoff = Date.now() - COOLDOWN_MS * 2;
  for (const [id, ts] of viewerCooldowns.entries()) {
    if (ts < cutoff) viewerCooldowns.delete(id);
  }
}, 60000);

// ======================================================
// WebSocket server for the game
// ======================================================
const wss = new WebSocketServer({ port: WS_PORT });
const clients = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);
  console.log(`[WS] Client connected (total: ${clients.size})`);

  ws.on('close', () => {
    clients.delete(ws);
    console.log(`[WS] Client disconnected (total: ${clients.size})`);
  });
});

function broadcast(data) {
  const message = JSON.stringify(data);
  for (const ws of clients) {
    if (ws.readyState === 1) {
      ws.send(message);
    }
  }
}

// ======================================================
// Twitch IRC client
// ======================================================
let socket = null;
let reconnectDelayMs = 2000;
let buffer = '';

function extractChannelFromInput(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';

  const withoutHash = raw.replace(/^#/, '');
  if (!withoutHash) return '';

  const lowered = withoutHash.toLowerCase();

  if (!/^https?:\/\//i.test(lowered)) {
    return lowered;
  }

  try {
    const u = new URL(lowered);
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length === 0) return '';

    // Accept forms like /channel, /popout/channel/chat
    if (parts[0] === 'popout' && parts[1]) return parts[1].replace(/^#/, '');
    return parts[0].replace(/^#/, '');
  } catch {
    return '';
  }
}

function normalizeChannels(list) {
  return list.map(extractChannelFromInput).filter(Boolean);
}

function parseTags(tagText) {
  const tags = {};
  if (!tagText) return tags;

  const parts = tagText.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;

    const key = part.slice(0, idx);
    const value = part
      .slice(idx + 1)
      .replace(/\\s/g, ' ')
      .replace(/\\:/g, ';')
      .replace(/\\r/g, '\r')
      .replace(/\\n/g, '\n')
      .replace(/\\\\/g, '\\');

    tags[key] = value;
  }

  return tags;
}

function sendIrc(line) {
  if (!socket || socket.destroyed) return;
  socket.write(`${line}\r\n`);
}

function handlePrivmsg(line) {
  const match = line.match(/^(?:@([^ ]+) )?:([^!]+)!([^ ]+) PRIVMSG #([^ ]+) :([\s\S]*)$/);
  if (!match) return;

  const tags = parseTags(match[1]);
  const nick = match[2];
  const channel = match[4];
  const text = (match[5] || '').trim();
  if (!text) return;

  const authorId = tags['user-id'] || tags['id'] || nick;
  if (isOnCooldown(authorId)) return;

  const codes = parseMessage(text);
  if (codes.length === 0) return;

  setCooldown(authorId);

  for (const code of codes) {
    console.log(`[Twitch #${channel}] Spawning ${code} (from ${nick}: "${text}")`);
    broadcast({ type: 'RESPAWN', code });
  }
}

function handleIrcLine(line) {
  if (!line) return;

  if (line.startsWith('PING ')) {
    sendIrc(`PONG ${line.slice(5)}`);
    return;
  }

  handlePrivmsg(line);
}

function connectToTwitch(channels) {
  return new Promise((resolve, reject) => {
    const joined = normalizeChannels(channels);
    if (joined.length === 0) {
      reject(new Error('No Twitch channels configured.')); 
      return;
    }

    socket = tls.connect(
      {
        host: 'irc.chat.twitch.tv',
        port: 6697,
        servername: 'irc.chat.twitch.tv',
      },
      () => {
        console.log('[Twitch] Connected to IRC server.');
        sendIrc(`PASS ${TWITCH_OAUTH_TOKEN}`);
        sendIrc(`NICK ${TWITCH_NICK}`);
        sendIrc('CAP REQ :twitch.tv/tags twitch.tv/commands');

        for (const ch of joined) {
          sendIrc(`JOIN #${ch}`);
        }

        resolve();
      }
    );

    socket.setEncoding('utf8');

    socket.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\r\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        handleIrcLine(line);
      }
    });

    socket.on('error', (err) => {
      console.error('[Twitch] Socket error:', err.message);
    });

    socket.on('close', () => {
      console.error('[Twitch] Connection closed. Reconnecting...');
      setTimeout(() => {
        connectWithRetry(channels);
      }, reconnectDelayMs);
      reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30000);
    });
  });
}

async function connectWithRetry(channels) {
  try {
    await connectToTwitch(channels);
    reconnectDelayMs = 2000;
    console.log(`[Twitch] Listening in: ${normalizeChannels(channels).map((c) => `#${c}`).join(', ')}`);
  } catch (err) {
    console.error('[Twitch] Failed to connect:', err.message);
    setTimeout(() => connectWithRetry(channels), reconnectDelayMs);
    reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30000);
  }
}

async function main() {
  console.log('========================================');
  console.log('  Flag Battle - Twitch Chat Bridge');
  console.log('========================================');
  console.log(`  WebSocket server on ws://localhost:${WS_PORT}`);
  console.log(`  Twitch nick: ${TWITCH_NICK}`);
  console.log(`  Cooldown per viewer: ${COOLDOWN_MS / 1000}s`);
  console.log('');

  const channels = normalizeChannels(TWITCH_CHANNEL_INPUTS);
  if (channels.length === 0) {
    throw new Error('Please configure at least one Twitch channel in TWITCH_CHANNEL_INPUTS.');
  }

  await connectWithRetry(channels);
}

main().catch((err) => {
  console.error('[FATAL]', err.message);
  process.exit(1);
});
