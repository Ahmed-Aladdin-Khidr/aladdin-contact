# aladdin-contact

One contact endpoint for every site on aladdinpop.com: `POST https://contact.aladdinpop.com/` (form or JSON).

Fields: `name`, `email`, `message`, `site`, `page`, `utm_*`; honeypot field `website` (leave empty, hide with CSS).

- CORS only for aladdinpop.com hosts (+ localhost).
- Rate limit: 5 per IP per hour (hashed IP, KV TTL).
- Mail via Brevo transactional API to the owner (reply-to = sender) + an auto-reply.
- Every lead stored in KV (`lead:<iso>-<hash>`) with site and UTM, even when mail is off.

Setup: `npx wrangler secret put BREVO_API_KEY` (key never in the repo), verify the sender domain in Brevo, `npx wrangler deploy`.
Turnstile is not used yet (needs dashboard terms); honeypot + rate limit instead.

Reliability: a real enquiry is persisted before Brevo is called. Mail failure leaves the saved enquiry intact and returns queued=true; no lead expiry is set. Owner notification and auto-reply use the existing secret. The response includes the saved lead id for authorized verification. Provider requests are bounded so forms do not wait indefinitely. Run npm test before deployment; tests never send real mail.
