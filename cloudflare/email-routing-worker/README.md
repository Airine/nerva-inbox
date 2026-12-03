# Nerva Cloudflare Email Routing Worker

This Worker forwards Cloudflare Email Routing messages to the authenticated Nerva inbox webhook.

## Set up the relay

1. Enable Email Routing for your forwarding domain and add the DNS records Cloudflare provides.
2. Set `NERVA_INBOUND_URL` in `wrangler.jsonc` to the public Nerva API endpoint.

   ```text
   https://inbox.example.com/api/email/inbound/cloudflare
   ```

3. Install dependencies and deploy the Worker.

   ```sh
   npm ci
   npm run deploy
   npx wrangler secret put NERVA_EMAIL_INBOUND_SECRET
   ```

4. Configure the Nerva API with the same `NERVA_EMAIL_INBOUND_SECRET` and set `NERVA_EMAIL_FORWARDING_DOMAIN` to your forwarding domain.
5. Create an Email Routing rule for the configured alias and select **Send to a Worker**, then **nerva-email-routing**.

## Local Contract

The Worker posts this shape to Nerva:

```json
{
  "provider": "cloudflare_email_routing",
  "envelope": { "from": "sender@example.com", "to": "alias@example.com" },
  "headers": {},
  "rawMimeBase64": "<base64-encoded raw MIME>",
  "rawSize": 1234,
  "receivedAt": "2026-06-12T00:00:00.000Z"
}
```

Nerva rejects requests without `x-nerva-email-signature`.
