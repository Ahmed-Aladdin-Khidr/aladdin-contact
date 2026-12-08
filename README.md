# aladdin-contact

One contact endpoint for every site on aladdinpop.com: `POST https://contact.aladdinpop.com/` (form or JSON).

Fields: `name`, `email`, `message`, `site`, `page`, `utm_*`; honeypot field `website` (leave empty, hide with CSS).

- CORS only for aladdinpop.com hosts (+ localhost).
- Rate limit: 5 per IP per hour (hashed IP, KV TTL).
- Mail via Brevo transactional API to the owner (reply-to = sender) + an auto-reply.
- Every lead stored in KV (`lead:<iso>-<hash>`) with site and UTM, even when mail is off.

Setup: `npx wrangler secret put BREVO_API_KEY` (key never in the repo), verify the sender domain in Brevo, `npx wrangler deploy`.
Turnstile is not used yet (needs dashboard terms); honeypot + rate limit instead.
