import { createServer } from "node:http";

const baseUrl = process.env.NERVA_BASE_URL ?? "http://localhost:3100";
let observedProviderRequest = false;

const server = createServer((_request, response) => {
  observedProviderRequest = true;
  response.writeHead(500, { "content-type": "application/json" });
  response.end(JSON.stringify({ error: "wechat should not call ChuAPI while coming soon" }));
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();

try {
  const response = await fetch(`${baseUrl}/api/connectors/wechat/connect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      finderToken: "token_from_wtapi",
      regionId: "440000",
      deviceType: "ipad",
      providerBaseUrl: `http://127.0.0.1:${port}`,
      requestRealQr: true
    })
  });
  const result = await response.json();
  assert(response.ok, `connect returned ${response.status}: ${JSON.stringify(result)}`);
  assert(observedProviderRequest === false, "wechat coming soon should not call the ChuAPI provider");
  assert(result.setupType === "coming_soon", `unexpected setup type ${result.setupType}`);
  assert(result.availability === "coming_soon", "wechat should report coming soon availability");
  assert(!result.qrCode, "wechat coming soon should not return a QR code");
  assert(!JSON.stringify(result).includes("token_from_wtapi"), "connect response leaked the raw token");

  const statusResponse = await fetch(`${baseUrl}/api/connectors/wechat/status`);
  const statusResult = await statusResponse.json();
  assert(statusResult.status === "coming_soon", `unexpected status ${statusResult.status}`);
  assert(statusResult.setup?.setupType === "coming_soon", "status should expose coming soon setup");

  const syncResponse = await fetch(`${baseUrl}/api/connectors/wechat/sync`, { method: "POST" });
  const syncResult = await syncResponse.json();
  assert(syncResult.skipped === true, "wechat sync should be skipped while coming soon");
  assert(syncResult.reason === "coming_soon", `unexpected sync skip reason ${syncResult.reason}`);

  console.log("wechat coming soon smoke passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
}
