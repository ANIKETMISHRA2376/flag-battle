// ─── YouTube Live Chat Scraper + WebSocket Bridge ───
// Scrapes YouTube live chat (no API key needed) and sends
// matched country codes to the React game via WebSocket.
//
// Usage:
//   1. Set CHANNEL_ID below to your YouTube channel ID
//   2. npm run dev  (start the game)
//   3. node server.js  (start the chat reader)

const https = require('https');
const http = require('http');
const { WebSocketServer } = require('ws');

// ══════════════════════════════════════════════════════
// CONFIGURATION — edit these
// ══════════════════════════════════════════════════════
// Add as many channels as you want — each entry scrapes independently
const CHANNELS = [
  { channelId: 'UCb8wkrd8WbVvdyF0cSY1ofw', videoId: '631ccy2iB7A', label: 'Channel 1' },
  { channelId: 'UCb8wkrd8WbVvdyF0cSY1ofw', videoId: 'ztcQYVW3_Ic', label: 'Channel 2' },  // ← fill in your 2nd channel
];
const WS_PORT = 8765;
const POLL_INTERVAL_MS = 100; // poll as fast as possible
const COOLDOWN_MS = 0; // NO cooldown — instant respawn

// ══════════════════════════════════════════════════════
// Flag lookup tables (must match src/flags.js exactly)
// ══════════════════════════════════════════════════════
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
  // ── Added: all remaining UN member states + notable territories ──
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
  { code: 'ST', name: 'São Tomé and Príncipe' }, { code: 'SI', name: 'Slovenia' },
  { code: 'SB', name: 'Solomon Islands' }, { code: 'SO', name: 'Somalia' },
  { code: 'SS', name: 'South Sudan' }, { code: 'SR', name: 'Suriname' },
  { code: 'KN', name: 'Saint Kitts and Nevis' }, { code: 'LC', name: 'Saint Lucia' },
  { code: 'VC', name: 'Saint Vincent' }, { code: 'WS', name: 'Samoa' },
  { code: 'TL', name: 'Timor-Leste' }, { code: 'TO', name: 'Tonga' },
  { code: 'TT', name: 'Trinidad and Tobago' }, { code: 'TV', name: 'Tuvalu' },
  { code: 'VU', name: 'Vanuatu' }, { code: 'YE', name: 'Yemen' },
  { code: 'PS', name: 'Palestine' }, { code: 'XK', name: 'Kosovo' },
];

// Build lookup maps
const codeSet = new Set(FLAGS.map((f) => f.code.toUpperCase()));
const nameLower = {};
FLAGS.forEach((f) => { nameLower[f.name.toLowerCase()] = f.code; });

// Regional indicator flag emoji → country code  (🇺🇸 → US)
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

// Parse a chat message → array of country codes found
function parseMessage(text) {
  const results = new Set();
  const upper = text.trim().toUpperCase();
  const lower = text.trim().toLowerCase();

  // 1. Exact 2-letter country code match (e.g. "US", "IN")
  if (upper.length === 2 && codeSet.has(upper)) {
    results.add(upper);
  }

  // 2. Full country name match (e.g. "india", "United States")
  if (nameLower[lower]) {
    results.add(nameLower[lower]);
  }

  // 3. Partial name match — check if message contains a country name
  for (const [name, code] of Object.entries(nameLower)) {
    if (lower.includes(name)) {
      results.add(code);
    }
  }

  // 4. Flag emoji (e.g. 🇺🇸)
  for (const code of emojiToCode(text)) {
    results.add(code);
  }

  return [...results];
}

// ══════════════════════════════════════════════════════
// Per-viewer cooldown tracker
// ══════════════════════════════════════════════════════
const viewerCooldowns = new Map(); // viewerId → lastSpawnTimestamp

function isOnCooldown(viewerId) {
  const last = viewerCooldowns.get(viewerId);
  if (!last) return false;
  return Date.now() - last < COOLDOWN_MS;
}

function setCooldown(viewerId) {
  viewerCooldowns.set(viewerId, Date.now());
}

// Clean up old entries every 60s to prevent memory leak
setInterval(() => {
  const cutoff = Date.now() - COOLDOWN_MS * 2;
  for (const [id, ts] of viewerCooldowns) {
    if (ts < cutoff) viewerCooldowns.delete(id);
  }
}, 60000);

// ══════════════════════════════════════════════════════
// YouTube Live Chat Scraper (per-channel state)
// ══════════════════════════════════════════════════════
function fetch(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cookie': 'CONSENT=PENDING+987; SOCS=CAESEwgDEgk2MjcxNjMyNjQaAmVuIAEaBgiA_LyaBg',
      },
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let next = res.headers.location;
        if (next.startsWith('/')) next = 'https://www.youtube.com' + next;
        return fetch(next, maxRedirects - 1).then(resolve).catch(reject);
      }
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(data));
      res.on('error', reject);
    }).on('error', reject);
  });
}

function fetchJson(url, body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const parsed = new URL(url);
    const options = {
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Content-Length': Buffer.byteLength(payload),
      },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('Invalid JSON response')); }
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// Each channel gets its own state object
function createChannelState(config) {
  return {
    label: config.label,
    channelId: config.channelId,
    videoId: config.videoId,
    continuation: null,
    innertubeKey: null,
    seenIds: new Set(),
    adaptiveInterval: POLL_INTERVAL_MS,
  };
}

async function findLiveVideoId(state) {
  console.log(`[${state.label}] Looking for live stream on channel ${state.channelId}...`);
  const html = await fetch(`https://www.youtube.com/channel/${state.channelId}/live`);

  const vidMatch = html.match(/\"videoId\"\s*:\s*\"([a-zA-Z0-9_-]{11})\"/);
  if (!vidMatch) {
    const altMatch = html.match(/watch\?v=([a-zA-Z0-9_-]{11})/);
    if (!altMatch) throw new Error(`[${state.label}] No live video found!`);
    return altMatch[1];
  }
  return vidMatch[1];
}

async function initChat(state, videoId) {
  console.log(`[${state.label}] Fetching chat page for video ${videoId}...`);

  let html = await fetch(`https://www.youtube.com/live_chat?v=${videoId}&is_popout=1`);

  let keyMatch = html.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
  let contMatch = html.match(/"continuation"\s*:\s*"([^"]+)"/);

  if (!contMatch) {
    console.log(`[${state.label}] Popout chat page failed, trying watch page...`);
    html = await fetch(`https://www.youtube.com/watch?v=${videoId}`);
    keyMatch = html.match(/"INNERTUBE_API_KEY"\s*:\s*"([^"]+)"/);
    contMatch = html.match(/"continuation"\s*:\s*"([^"]+)"/);
  }

  if (keyMatch) state.innertubeKey = keyMatch[1];
  else state.innertubeKey = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';

  if (!contMatch) throw new Error(`[${state.label}] Could not find chat continuation token. Is the stream live?`);
  state.continuation = contMatch[1];
  console.log(`[${state.label}] Chat initialized successfully!`);
}

async function pollChat(state) {
  if (!state.continuation || !state.innertubeKey) return [];

  try {
    const data = await fetchJson(
      `https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=${state.innertubeKey}`,
      {
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20240101.00.00',
          },
        },
        continuation: state.continuation,
      }
    );

    const contActions = data?.continuationContents?.liveChatContinuation?.continuations;
    if (contActions) {
      let bestToken = null;
      let bestTimeout = null;
      for (const c of contActions) {
        if (c?.invalidationContinuationData?.continuation) {
          bestToken = c.invalidationContinuationData.continuation;
          bestTimeout = c.invalidationContinuationData.timeoutMs || POLL_INTERVAL_MS;
          break;
        }
        if (c?.timedContinuationData?.continuation) {
          bestToken = c.timedContinuationData.continuation;
          bestTimeout = c.timedContinuationData.timeoutMs || POLL_INTERVAL_MS;
        }
        if (!bestToken && c?.reloadContinuationData?.continuation) {
          bestToken = c.reloadContinuationData.continuation;
        }
      }
      if (bestToken) state.continuation = bestToken;
      if (bestTimeout) state.adaptiveInterval = Math.max(250, Math.min(bestTimeout, 1000));
    }

    const actions = data?.continuationContents?.liveChatContinuation?.actions || [];
    const messages = [];

    for (const action of actions) {
      const item = action?.addChatItemAction?.item?.liveChatTextMessageRenderer;
      if (!item) continue;

      const msgId = item.id;
      if (state.seenIds.has(msgId)) continue;
      state.seenIds.add(msgId);

      if (state.seenIds.size > 5000) {
        const arr = [...state.seenIds];
        state.seenIds = new Set(arr.slice(arr.length - 2000));
      }

      const authorId = item.authorExternalChannelId || item.authorName?.simpleText || msgId;
      const runs = item.message?.runs || [];
      const text = runs.map((r) => r.text || r.emoji?.emojiId || '').join('');

      if (text.trim()) {
        messages.push({ authorId, text: text.trim() });
      }
    }

    return messages;
  } catch (err) {
    console.error(`[${state.label}] Poll error:`, err.message);
    return [];
  }
}

// ══════════════════════════════════════════════════════
// WebSocket Server
// ══════════════════════════════════════════════════════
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
  const msg = JSON.stringify(data);
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

// ══════════════════════════════════════════════════════
// Main Loop — starts one poll loop per channel
// ══════════════════════════════════════════════════════
async function startChannelLoop(state) {
  const videoId = state.videoId || await findLiveVideoId(state);
  console.log(`[${state.label}] Using video: https://youtube.com/watch?v=${videoId}`);

  await initChat(state, videoId);
  console.log(`[${state.label}] Polling chat (starting at ${POLL_INTERVAL_MS}ms, adaptive)...\n`);

  async function pollLoop() {
    try {
      const t0 = Date.now();
      const messages = await pollChat(state);
      const elapsed = Date.now() - t0;

      for (const { authorId, text } of messages) {
        const codes = parseMessage(text);
        if (codes.length === 0) continue;

        for (const code of codes) {
          console.log(`[${state.label}] Spawning ${code} (from: "${text}")`);
          broadcast({ type: 'RESPAWN', code });
        }
      }

      if (messages.length > 0) {
        console.log(`[${state.label}] Got ${messages.length} msg(s) in ${elapsed}ms — next poll in ${state.adaptiveInterval}ms`);
      }
    } catch (err) {
      console.error(`[${state.label}] Loop error:`, err.message);
    }

    setTimeout(pollLoop, state.adaptiveInterval);
  }

  pollLoop();
}

async function main() {
  console.log('════════════════════════════════════════');
  console.log('  Flag Battle — YouTube Chat Bridge');
  console.log('════════════════════════════════════════');
  console.log(`  WebSocket server on ws://localhost:${WS_PORT}`);
  console.log(`  Channels: ${CHANNELS.length}`);
  console.log(`  Cooldown per viewer: ${COOLDOWN_MS / 1000}s`);
  console.log('');

  // Filter out empty/unconfigured channels
  const activeChannels = CHANNELS.filter(c => c.channelId || c.videoId);

  if (activeChannels.length === 0) {
    console.error('⚠  ERROR: No channels configured! Fill in CHANNELS array in server.js');
    process.exit(1);
  }

  // Start each channel's poll loop independently
  const startPromises = activeChannels.map(config => {
    const state = createChannelState(config);
    return startChannelLoop(state).catch(err => {
      console.error(`[${config.label}] FAILED to start: ${err.message}`);
      console.error(`[${config.label}] Will skip this channel.`);
    });
  });

  await Promise.all(startPromises);
}

main().catch((err) => {
  console.error('[FATAL]', err.message);
  process.exit(1);
});
