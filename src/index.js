// One contact endpoint for every aladdinpop.com site: CORS (our hosts), honeypot, per-IP rate limit,
// Brevo transactional mail to Ahmed (reply-to = sender) + auto-reply, lead stored in KV with site + UTM.
const ALLOWED = /^https:\/\/((www|secure|bloom|booking|bookwell|test)\.)?aladdinpop\.com$|^https:\/\/[a-z0-9-]+\.(aladdinpop-portfolio|bookwell)\.pages\.dev$|^https:\/\/wp-secure\.freedev\.app$|^http:\/\/localhost(:\d+)?$/;
const LIMIT = 5, WINDOW = 3600; // 5 messages per IP per hour
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function cors(origin) {
  const h = { vary: 'Origin' };
  if (origin && ALLOWED.test(origin)) Object.assign(h, { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' });
  return h;
}

async function brevo(env, body) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(4500) });
  return r.ok;
}

export async function handle(req, env) {
  const origin = req.headers.get('origin') || '';
  const h = cors(origin);
  const json = (o, status = 200) => Response.json(o, { status, headers: h });
  if (req.method === 'OPTIONS') return new Response(null, { status: ALLOWED.test(origin) ? 204 : 403, headers: h });
  if (req.method === 'GET') return json({ ok: true, service: 'aladdin-contact' });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (origin && !ALLOWED.test(origin)) return json({ error: 'origin' }, 403);

  const ct = req.headers.get('content-type') || '';
  let f = {};
  try { f = ct.includes('json') ? await req.json() : Object.fromEntries(await req.formData()); } catch { return json({ error: 'Bad request.' }, 400); }

  if (f.website || f.company_url) return json({ ok: true }); // honeypot: pretend success
  const name = clip(f.name, 100), email = clip(f.email, 200).toLowerCase(), message = clip(f.message, 4000);
  const site = clip(f.site || (origin && new URL(origin).hostname) || 'unknown', 80);
  const utm = {}; for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) if (f[k]) utm[k] = clip(f[k], 80);
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || message.length < 5) return json({ error: 'Please add your name, a valid email and a short message.' }, 400);

  const ip = req.headers.get('cf-connecting-ip') || '0';
  const ipHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip + 'aladdin')))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  const rk = 'rl:' + ipHash, n = Number(await env.LEADS.get(rk) || 0);
  if (n >= LIMIT) return json({ error: 'Too many messages. Please try again in an hour or email directly.' }, 429);
  await env.LEADS.put(rk, String(n + 1), { expirationTtl: WINDOW });

  const ts = new Date().toISOString(), id = ts + '-' + ipHash.slice(0, 6);
  const lead = { id, ts, site, name, email, message, utm, page: clip(f.page, 300), mailed: false, auto_replied: false };
  // Persist first: notification failure must never lose a genuine enquiry. No lead TTL.
  await env.LEADS.put('lead:' + id, JSON.stringify(lead));
  try {

  if (env.BREVO_API_KEY) {
    const sender = { email: env.FROM_EMAIL, name: env.FROM_NAME };
    lead.mailed = await brevo(env, { sender, to: [{ email: env.TO_EMAIL }], replyTo: { email, name }, subject: `New lead from ${site}: ${name}`,
      textContent: `${name} <${email}>\nSite: ${site}\nPage: ${lead.page}\nUTM: ${JSON.stringify(utm)}\n\n${message}` });
    if (lead.mailed) lead.auto_replied = await brevo(env, { sender, to: [{ email, name }], replyTo: { email: env.TO_EMAIL }, subject: 'Thanks, I got your message',
      htmlContent: `<p>Hi ${esc(name)},</p><p>Thanks for reaching out via ${esc(site)}. I read every message myself and will reply within one working day.</p><p>Ahmed Aladdin<br>WordPress &amp; full-stack developer<br><a href="https://aladdinpop.com/?utm_source=email&utm_medium=autoreply&utm_campaign=portfolio">aladdinpop.com</a></p>` });
  }
  } catch { lead.delivery_error = 'notification_unconfirmed'; }
  await env.LEADS.put('lead:' + id, JSON.stringify(lead));
  return json({ ok: true, queued: !lead.mailed, id });
}

export default { fetch: handle };
