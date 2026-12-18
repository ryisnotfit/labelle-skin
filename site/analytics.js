/* LaBelle Skin analytics. Both IDs are empty until the real values come from the owner's accounts; empty means that tool stays off.
   Sends visit and click events only: no names, phone numbers, emails or form data. One delegated listener, so each click is counted once. */
(function(){
  var GA_ID = '';        // GA4 Measurement ID from the LaBelle Skin GA4 property (looks like G-XXXXXXXXXX)
  var CF_BEACON = '';    // Cloudflare Web Analytics token, only if automatic setup is not used
  if (window.__lbAnalytics) return; window.__lbAnalytics = true;

  // First party counts: every visit and tracked click goes to /e on this site (see src/worker.js). Owner devices are skipped.
  var owner = document.cookie.indexOf('lb_owner=1') > -1;
  var TRACK = { '/instagram': 'instagram', '/tiktok': 'tiktok', '/facebook': 'facebook', '/google': 'google', '/yelp': 'yelp', '/email': 'email', '/text': 'sms', '/qr': 'qr' };
  var REF = { 'google.': 'google_search', 'bing.': 'bing', 'instagram.': 'instagram', 'facebook.': 'facebook', 'tiktok.': 'tiktok', 'yelp.': 'yelp', 'yahoo.': 'yahoo', 'duckduckgo.': 'duckduckgo' };
  var source = 'direct';
  try {
    source = sessionStorage.getItem('lb_src') || '';
    if (!source) {
      if (TRACK[location.pathname]) source = TRACK[location.pathname];
      else if (document.referrer && document.referrer.indexOf(location.host) < 0) { source = 'referral'; var rh = new URL(document.referrer).hostname; for (var r in REF) if (rh.indexOf(r) > -1) source = REF[r]; }
      else source = 'direct';
      sessionStorage.setItem('lb_src', source);
    }
  } catch (_) {}
  // Show the clean home address after a tracking link, so shared links don't carry the source along.
  if (TRACK[location.pathname] && history.replaceState) history.replaceState(null, '', '/' + location.hash);
  function send(n, p){ if (owner) return; var b = JSON.stringify({ n: n, d: p.service || p.item || p.network || '', s: source, p: p.placement || '' }); if (!(navigator.sendBeacon && navigator.sendBeacon('/e', new Blob([b], { type: 'application/json' })))) fetch('/e', { method: 'POST', body: b, keepalive: true, headers: { 'Content-Type': 'application/json' } }); }
  send('view', {});

  if (CF_BEACON) { var c = document.createElement('script'); c.defer = true; c.src = 'https://static.cloudflareinsights.com/beacon.min.js'; c.setAttribute('data-cf-beacon', JSON.stringify({ token: CF_BEACON })); document.head.appendChild(c); }
  var gtag = function(){};
  if (GA_ID && !owner) {
  var g = document.createElement('script'); g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID; document.head.appendChild(g);
  window.dataLayer = window.dataLayer || [];
  gtag = function(){ dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
  }

  var SOCIAL = { 'instagram.com': 'instagram', 'tiktok.com': 'tiktok', 'facebook.com': 'facebook' };
  function placement(a){ var s = a.closest('section[id],header,footer,.bookbar'); return s ? (s.id || s.className.split(' ')[0] || s.tagName.toLowerCase()) : 'page'; }
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a[href]'); if (!a) return;
    var h = a.getAttribute('href'), t = a.dataset.link, p = { placement: placement(a) }, name;
    if (t === 'book') { name = 'book_click'; p.service = a.dataset.service || 'any'; }
    else if (t === 'shop') { name = 'shop_click'; var sp = a.querySelector('span'); p.item = sp ? sp.textContent.trim() : 'all'; }
    else if (t === 'gift') name = 'gift_card_click';
    else if (t === 'directions') name = 'directions_click';
    else if (h.indexOf('tel:') === 0) name = 'phone_click';
    else if (h.indexOf('sms:') === 0) name = 'sms_click';
    else if (h.indexOf('mailto:') === 0) name = 'email_click';
    else { for (var d in SOCIAL) if (a.hostname && a.hostname.indexOf(d) > -1) { name = 'social_click'; p.network = SOCIAL[d]; } }
    if (name) { send(name, p); p.transport_type = 'beacon'; gtag('event', name, p); }
  }, true);
})();
