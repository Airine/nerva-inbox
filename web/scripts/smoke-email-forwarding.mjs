const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
const inboundSecret = process.env.NERVA_EMAIL_INBOUND_SECRET ?? "dev-inbound-secret";
const accessToken = process.env.NERVA_ACCESS_TOKEN ?? "nerva-local-dev";
const forwardingDomain = process.env.NERVA_EMAIL_FORWARDING_DOMAIN ?? "inbox.example.test";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

async function request(path, init, expectedStatus = 200) {
  const headers = new Headers(init?.headers);
  headers.set("x-nerva-token", accessToken);
  const response = await fetch(`${baseUrl}${path}`, { ...init, headers });
  const body = await response.json().catch(() => undefined);
  if (response.status !== expectedStatus) {
    throw new Error(`${path} returned ${response.status}, expected ${expectedStatus}: ${JSON.stringify(body)}`);
  }
  return body;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const setup = await request("/api/connectors/email/forwarding-address", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ sourceAddress: "owner@example.com" })
});
assert(setup.forwardingAlias, "forwarding setup should return an alias");
assert(setup.forwardingAlias.startsWith("owner_example_com.") && setup.forwardingAlias.endsWith("@" + forwardingDomain), `unexpected forwarding alias ${setup.forwardingAlias}`);
assert(setup.mode === "forwarding", "email setup should use forwarding mode");
assert(setup.verificationStatus === "waiting_forward", "new forwarding setup should wait for first forwarded mail");

const unsigned = await request("/api/email/inbound", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ to: setup.forwardingAlias, from: "gmail-noreply@google.com", subject: "Gmail Forwarding Confirmation" })
}, 401);
assert(unsigned.error?.includes("signature"), "unsigned inbound should fail with signature error");

const verification = await request("/api/email/inbound", {
  method: "POST",
  headers: { "content-type": "application/json", "x-nerva-email-signature": inboundSecret },
  body: JSON.stringify({
    providerMessageId: `gmail-forward-confirmation-${runId}`,
    messageId: `<gmail-forward-confirmation-${runId}@example.com>`,
    to: setup.forwardingAlias,
    from: "forwarding-noreply@google.com",
    subject: "Gmail Forwarding Confirmation - Receive Mail from owner@example.com",
    text: "Please click the verification link to allow forwarding."
  })
});
assert(verification.ok === true, "signed verification inbound should succeed");
assert(verification.verificationStatus === "verified", "verification inbound should mark forwarding verified");
const activity = await request("/api/activity");
assert(activity.some(entry => entry.action === "email_forwarding_verification_received"), "verification inbound should write verification audit");

const mail = await request("/api/email/inbound", {
  method: "POST",
  headers: { "content-type": "application/json", "x-nerva-email-signature": inboundSecret },
  body: JSON.stringify({
    providerMessageId: `forwarded-real-${runId}`,
    messageId: `<forwarded-real-${runId}@example.com>`,
    to: setup.forwardingAlias,
    from: "ana@example.com",
    subject: "Forwarded launch note",
    text: "Can you review the launch note before Friday?",
    receivedAt: "2026-06-12T10:00:00.000Z"
  })
});
assert(mail.ok === true, "signed inbound mail should succeed");
assert(mail.sourceItem?.provider === "email", "inbound source item should use email provider");
assert(mail.sourceItem?.providerId === `<forwarded-real-${runId}@example.com>`, "inbound should prefer Message-ID as provider id");
assert(mail.normalizedInboxItem?.source === "email", "inbound should create email inbox item");
assert(mail.normalizedInboxItem?.subject === "Forwarded launch note", "inbound should preserve subject");
assert(mail.auditLog?.action === "email_inbound_received", "inbound should write received audit");

const duplicate = await request("/api/email/inbound", {
  method: "POST",
  headers: { "content-type": "application/json", "x-nerva-email-signature": inboundSecret },
  body: JSON.stringify({
    providerMessageId: `forwarded-real-${runId}`,
    messageId: `<forwarded-real-${runId}@example.com>`,
    to: setup.forwardingAlias,
    from: "ana@example.com",
    subject: "Forwarded launch note",
    text: "Duplicate copy"
  })
});
assert(duplicate.duplicate === true, "duplicate inbound should be reported");
assert(duplicate.auditLog?.action === "connector_sync_duplicate", "duplicate inbound should write duplicate audit");

const status = await request("/api/connectors/email/status");
assert(status.setup?.mode === "forwarding", "email status should keep forwarding mode");
assert(status.setup?.verificationStatus === "verified", "email status should expose verified forwarding");
assert(status.setup?.lastInboundAt, "email status should expose last inbound time");

const changedSource = await request("/api/connectors/email/forwarding-address", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ sourceAddress: "other-user@example.com" })
});
assert(changedSource.forwardingAlias.startsWith("other_user_example_com.") && changedSource.forwardingAlias.endsWith("@" + forwardingDomain), "changed source email should generate a matching alias");
assert(changedSource.forwardingAlias !== setup.forwardingAlias, "changed source email should not reuse the previous alias");

const cloudflareUnsigned = await request("/api/email/inbound/cloudflare", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    provider: "cloudflare_email_routing",
    envelope: { from: "reporter@example.com", to: changedSource.forwardingAlias },
    headers: { subject: "Cloudflare unsigned mail", "message-id": `<cf-unsigned-${runId}@example.com>` },
    rawMime: "Subject: Cloudflare unsigned mail\r\n\r\nUnsigned body"
  })
}, 401);
assert(cloudflareUnsigned.error?.includes("signature"), "unsigned Cloudflare inbound should fail with signature error");

const cloudflareMail = await request("/api/email/inbound/cloudflare", {
  method: "POST",
  headers: { "content-type": "application/json", "x-nerva-email-signature": inboundSecret },
  body: JSON.stringify({
    provider: "cloudflare_email_routing",
    envelope: { from: "reporter@example.com", to: changedSource.forwardingAlias },
    headers: {
      from: "reporter@example.com",
      to: changedSource.forwardingAlias,
      subject: "Cloudflare routed story",
      "message-id": `<cf-routed-${runId}@example.com>`
    },
    rawMime: [
      "From: reporter@example.com",
      `To: ${changedSource.forwardingAlias}`,
      "Subject: Cloudflare routed story",
      `Message-ID: <cf-routed-${runId}@example.com>`,
      "",
      "This arrived through Cloudflare Email Routing."
    ].join("\r\n"),
    rawSize: 240,
    receivedAt: "2026-06-12T11:00:00.000Z"
  })
});
assert(cloudflareMail.ok === true, "signed Cloudflare inbound should succeed");
assert(cloudflareMail.inboxItemId, "Cloudflare acknowledgement should identify the inbox item");
const routed = await request(`/api/inbox/${cloudflareMail.inboxItemId}`);
assert(routed.subject === "Cloudflare routed story", "Cloudflare inbound should preserve subject");
assert(routed.connectorContext?.providerId === `<cf-routed-${runId}@example.com>`, "Cloudflare inbound should use Message-ID");

console.log("email forwarding smoke passed");
