// LaBelle Skin production worker: booking attribution routes, legacy Square Online redirects, security headers.
// Every redirect target is built from the fixed constants below, never from request input, so nothing here can act as an open redirect.

const HOST = 'www.labelleskinspa.com';
const BOOK = 'https://book.squareup.com/appointments/pdfn3bvudckxz7/location/L3X97JDPF4MEA/services';
// Square Online store (shop, product pages, gift cards) after the domain moves. Verify it serves the store, then set SHOP_FINAL = true (switches 302 to 301).
const SHOP = 'https://labelle-skin.square.site';
const SHOP_FINAL = false;

// /book/<source>: [utm_source, utm_medium]
const SOURCES = {
  legacy: ['labelleskinspa_legacy', 'referral'],
  instagram: ['instagram', 'social'], facebook: ['facebook', 'social'], tiktok: ['tiktok', 'social'],
  google: ['google', 'business_profile'], yelp: ['yelp', 'listing'], email: ['email', 'email'],
  sms: ['sms', 'sms'], qr: ['qr', 'print'], website: ['website', 'internal'],
};
// /book/<source>/<service>: Square service IDs (same as the Book Now links on the site)
const SERVICES = {
  'custom-60': 'A4IXF5T24WJMZI44CEX6Z4AK', 'custom-90': 'DIEZYJHGGJWBZEZZNYWZF357', dermaplane: 'SCTU2KIKBZJIWRGGUBNIT7IS',
  model: 'XG3OJ3JVDZZKMOYJI7UCNGGR', acne: 'BUKCBPAWTMR7BUO55MT7RTXZ', 'anti-aging': 'FZVD56R4J7K3MADGE3GDGGIQ',
};
// Platform tracking links (see TRACKING-LINKS.md): each serves the homepage at its own address and records the visit under that source.
const TRACK = { '/instagram': 'instagram', '/tiktok': 'tiktok', '/facebook': 'facebook', '/google': 'google', '/yelp': 'yelp', '/email': 'email', '/text': 'sms', '/qr': 'qr' };
// First party action counts (D1 database labelle-stats, table events). Only these names are stored; no IP, user agent, names or contact details.
const EVENTS = new Set(['view', 'book_click', 'shop_click', 'gift_card_click', 'phone_click', 'sms_click', 'email_click', 'directions_click', 'social_click', 'book_link']);
const OWNER = 'lb_owner=1';
const clean = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9 _.-]/g, '').slice(0, 48);
function record(env, ctx, request, name, detail, source, placement) {
  if (!env.STATS || (request.headers.get('Cookie') || '').includes(OWNER)) return;
  const now = new Date(Date.now() - 8 * 3600e3); // Las Vegas day (PST)
  const q = env.STATS.prepare('INSERT INTO events (ts, day, name, detail, source, placement, country) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), now.toISOString().slice(0, 10), name, clean(detail), clean(source) || 'direct', clean(placement), request.cf?.country || '');
  ctx.waitUntil(q.run().catch(() => {}));
}
const PREVIEW_BOT = /bot|crawl|spider|slurp|facebookexternalhit|meta-externalagent|preview|whatsapp|telegram|discord|skype|embedly|quora|pinterest|vkshare|bitly|curl|wget|python|headless/i;

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'sha256-cvlem2Rlcb+inScVb7910PMAU98gRDEfAIUVUKXOWd4=' https://www.googletagmanager.com https://static.cloudflareinsights.com",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://cloudflareinsights.com",
  "frame-src https://www.google.com",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'", 'upgrade-insecure-requests',
].join('; ');
const SECURITY = {
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Content-Security-Policy': CSP,
};

const redirect = (to, status, extra = {}) => new Response(null, { status, headers: { Location: to, ...extra } });
const NO_STORE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

function book(request, env, ctx, source, service) {
  const known = Object.hasOwn(SOURCES, source);
  const svc = service && Object.hasOwn(SERVICES, service) ? service : '';
  const [utmSource, utmMedium] = known ? SOURCES[source] : ['other', 'unknown'];
  const dest = new URL(svc ? `${BOOK}/${SERVICES[svc]}` : BOOK);
  dest.searchParams.set('utm_source', utmSource);
  dest.searchParams.set('utm_medium', utmMedium);
  dest.searchParams.set('utm_campaign', 'booking');
  // Count the click once, server side, with no IP, user agent or personal data. Link preview bots and HEAD requests are not counted.
  const ua = request.headers.get('User-Agent') || '';
  if (request.method === 'GET' && !PREVIEW_BOT.test(ua)) {
    const row = { blobs: [known ? source : 'other', svc || 'any', request.cf?.country || ''], indexes: [known ? source : 'other'], doubles: [1] };
    try { env.BOOK_CLICKS?.writeDataPoint(row); } catch (_) { /* analytics must never block a booking */ }
    record(env, ctx, request, 'book_link', row.blobs[1], row.blobs[0], 'link');
    console.log(JSON.stringify({ event: 'book_redirect', source: row.blobs[0], service: row.blobs[1] }));
  }
  return redirect(dest.toString(), 302, NO_STORE);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // One canonical host: labelleskinspa.com and any other hostname go to https://www.labelleskinspa.com, path and query kept.
    if (url.hostname === 'labelleskinspa.com' || (url.hostname === HOST && url.protocol !== 'https:')) return redirect(`https://${HOST}${path}${url.search}`, 301);

    // Booking routes: /book, /book/<source>, /book/<source>/<service>
    const m = path.match(/^\/book(?:\/([a-z]+)(?:\/([a-z0-9-]+))?)?\/?$/);
    if (m) return book(request, env, ctx, m[1] || 'website', m[2]);

    // Old Square Online booking address (bookmarks, current listings) still reaches booking, counted as "legacy".
    if (path === '/s/appointments') return book(request, env, ctx, 'legacy');

    // Click and visit beacon from analytics.js
    if (path === '/e' && request.method === 'POST') {
      try {
        const e = await request.json();
        if (EVENTS.has(e.n) && e.n !== 'book_link' && !PREVIEW_BOT.test(request.headers.get('User-Agent') || '')) record(env, ctx, request, e.n, e.d, e.s, e.p);
      } catch (_) { /* ignore malformed beacons */ }
      return new Response(null, { status: 204, headers: NO_STORE });
    }
    // Private pages: the stats report and the "don't count this device" switch. Keys are Worker secrets.
    const priv = path.match(/^\/(stats|this-device)\/([A-Za-z0-9_-]+)$/);
    if (priv) {
      const key = priv[1] === 'stats' ? env.STATS_KEY : env.DEVICE_KEY;
      if (!key || priv[2] !== key) { const nf = await env.ASSETS.fetch(new Request(new URL('/404', request.url))); return new Response(nf.body, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', ...NO_STORE } }); }
      if (priv[1] === 'stats') return report(env, url);
      const page = '<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Device excluded</title><body style="font:17px system-ui;padding:32px;max-width:520px">This browser is now excluded from LaBelle Skin visit and click counts. Open this link once on every browser and device you use.<p><a href="/">Back to the site</a></body>';
      return new Response(page, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': `${OWNER}; Max-Age=157680000; Path=/; Secure; SameSite=Lax`, ...NO_STORE } });
    }
    // Platform tracking links serve the homepage (canonical stays /, noindex on the tracking address).
    if (Object.hasOwn(TRACK, path)) {
      const home = await env.ASSETS.fetch(new Request(new URL('/', request.url), request));
      const res = new Response(home.body, home);
      for (const [k, v] of Object.entries(SECURITY)) res.headers.set(k, v);
      res.headers.set('X-Robots-Tag', 'noindex');
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }

    // Store links on the new site
    if (path === '/shop') return redirect(`${SHOP}/s/shop`, 302, { 'Cache-Control': 'no-store' });
    if (path === '/gift-cards') return redirect(`${SHOP}/s/gift-cards`, 302, { 'Cache-Control': 'no-store' });
    // Old Square Online store addresses keep working and pass their search value to the same page on the store host.
    if (/^\/(s\/(shop|gift-cards|order|search)\/?$|shop\/[^/]+\/[A-Z0-9]+\/?$|product\/[^/]+\/[A-Z0-9]+\/?$)/.test(path)) {
      return redirect(SHOP + path + url.search, SHOP_FINAL ? 301 : 302, SHOP_FINAL ? {} : { 'Cache-Control': 'no-store' });
    }

    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    if (path === '/404' || res.status === 404) out.headers.set('X-Robots-Tag', 'noindex');
    // Test copies (workers.dev) stay out of search results.
    if (url.hostname !== HOST) out.headers.set('X-Robots-Tag', 'noindex, nofollow');
    const type = out.headers.get('Content-Type') || '';
    if (/\.(jpg|png|ico|css|js)$/.test(path)) out.headers.set('Cache-Control', /\/img\//.test(path) ? 'public, max-age=2592000' : 'public, max-age=86400');
    else if (type.includes('text/html')) out.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    return out;
  },
};

// Private stats report: last N days (default 30) of visits and actions, from the events table.
async function report(env, url) {
  const days = Math.min(Math.max(parseInt(url.searchParams.get('days'), 10) || 30, 1), 365);
  const since = new Date(Date.now() - 8 * 3600e3 - (days - 1) * 864e5).toISOString().slice(0, 10);
  const q = (sql) => env.STATS.prepare(sql).bind(since).all().then((r) => r.results);
  const [bySource, byAction, actionSource, detail, daily] = await Promise.all([
    q("SELECT source, COUNT(*) n FROM events WHERE day >= ? AND name = 'view' GROUP BY source ORDER BY n DESC"),
    q("SELECT name, COUNT(*) n FROM events WHERE day >= ? AND name != 'view' GROUP BY name ORDER BY n DESC"),
    q("SELECT source, name, COUNT(*) n FROM events WHERE day >= ? AND name != 'view' GROUP BY source, name ORDER BY n DESC"),
    q("SELECT name, detail, placement, COUNT(*) n FROM events WHERE day >= ? AND name IN ('book_click','shop_click','book_link','social_click') GROUP BY name, detail, placement ORDER BY n DESC"),
    q("SELECT day, SUM(name = 'view') views, SUM(name IN ('book_click','book_link')) book, SUM(name IN ('shop_click','gift_card_click')) shop, SUM(name IN ('phone_click','sms_click','email_click','directions_click')) contact FROM events WHERE day >= ? GROUP BY day ORDER BY day DESC"),
  ]);
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const label = { view: 'Visits', book_click: 'Book Now clicks (site)', book_link: 'Booking links (from profiles)', shop_click: 'Shop clicks', gift_card_click: 'Gift card clicks', phone_click: 'Calls', sms_click: 'Texts', email_click: 'Emails', directions_click: 'Directions', social_click: 'Social profile clicks' };
  const table = (title, cols, rows) => `<h2>${title}</h2>` + (rows.length ? `<table><tr>${cols.map((c) => `<th>${c[0]}</th>`).join('')}</tr>${rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(c[1] === 'name' ? label[r.name] || r.name : r[c[1]])}</td>`).join('')}</tr>`).join('')}</table>` : '<p class=m>Nothing yet.</p>');
  const html = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><meta name=robots content=noindex><title>LaBelle Skin stats</title>
<style>body{font:15px system-ui;margin:0 auto;padding:24px;max-width:760px;color:#2a1f1f}h1{font-size:22px}h2{font-size:16px;margin-top:28px}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e6dcd6}td:last-child,th:last-child{text-align:right}.m{color:#7a6a66}nav a{margin-right:12px}</style>
<h1>LaBelle Skin: last ${days} days</h1><nav><a href="?days=7">7 days</a><a href="?days=30">30 days</a><a href="?days=90">90 days</a></nav>
<p class=m>Visits and clicks on labelleskinspa.com. Bookings and purchases finish in Square, so check Square for completed appointments and orders. Devices opened with the private exclusion link are not counted.</p>
${table('Visits by source', [['Source', 'source'], ['Visits', 'n']], bySource)}
${table('Actions', [['Action', 'name'], ['Count', 'n']], byAction)}
${table('Actions by source', [['Source', 'source'], ['Action', 'name'], ['Count', 'n']], actionSource)}
${table('Booking, shop and social detail', [['Action', 'name'], ['Item', 'detail'], ['Where', 'placement'], ['Count', 'n']], detail)}
${table('By day', [['Day', 'day'], ['Visits', 'views'], ['Booking', 'book'], ['Shop and gifts', 'shop'], ['Contact', 'contact']], daily)}`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', ...NO_STORE } });
}
