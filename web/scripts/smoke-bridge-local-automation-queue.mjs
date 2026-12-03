import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const baseUrl = process.env.NERVA_SMOKE_BASE_URL || "http://localhost:3100";
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const serverStore = await readFile(new URL("../lib/server-store.ts", import.meta.url), "utf8");
const bridgeWorker = await readFile(new URL("./local-bridge-worker.mjs", import.meta.url), "utf8");
const executorSource = await readFile(new URL("./local-rpa-executor.mjs", import.meta.url), "utf8");
const e2eScript = await readFile(new URL("./e2e-local-fallback.mjs", import.meta.url), "utf8").catch(() => "");
const pairedE2eScript = await readFile(new URL("./e2e-local-fallback-paired.mjs", import.meta.url), "utf8").catch(() => "");

if (process.env.NERVA_ALLOW_ONLINE_WORKER_QUEUE_SMOKE !== "1") {
  const statusResponse = await fetch(`${baseUrl}/api/bridge/status`).catch(() => null);
  if (statusResponse?.ok) {
    const status = await statusResponse.json();
    assert.notEqual(
      status.capabilities?.localAutomation?.worker?.online,
      true,
      "bridge local automation queue smoke must run without a continuous worker online; stop bridge:local or set NERVA_ALLOW_ONLINE_WORKER_QUEUE_SMOKE=1 intentionally"
    );
  }
}

const fallback = {
  kind: "lark_desktop_send",
  provider: "lark",
  actionId: "action-lark-target-chat",
  idempotencyKey: `queue-smoke-${Date.now()}`,
  reason: "Feishu OpenAPI blocks this target",
  label: "Send with local Feishu app",
  bridgeRequired: true,
  skill: "local_desktop_messaging",
  target: {
    chatId: "oc_queue_test",
    userId: "ou_queue_test",
    chatType: "p2p",
    displayName: "Queue Test"
  },
  payload: {
    text: `queue smoke ${Date.now()}`
  },
  instructions: ["Open Feishu", "Find Queue Test", "Paste", "Send once"]
};

const wechatFallback = {
  kind: "wechat_desktop_send",
  provider: "wechat",
  actionId: "action-wechat-approved",
  idempotencyKey: `queue-smoke-wechat-${Date.now()}`,
  reason: "WeChat provider send is paused",
  label: "Send with local WeChat app",
  bridgeRequired: true,
  skill: "local_desktop_messaging",
  target: {
    chatId: "wxid_queue_test",
    displayName: "WeChat Queue Test"
  },
  payload: {
    text: `wechat queue smoke ${Date.now()}`
  },
  instructions: ["Open WeChat", "Find WeChat Queue Test", "Paste", "Send once"]
};

async function createPreparedTargetCheck(targetFallback, targetName) {
  const response = await fetch(`${baseUrl}/api/local-automation/runs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fallback: targetFallback, queueOnly: true, prepareOnly: true })
  });
  assert.equal(response.status, 202, "target-check helper should queue prepare-only run");
  const created = await response.json();
  const nextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?runId=${encodeURIComponent(created.id)}`);
  assert.equal(nextResponse.status, 200, "target-check helper should claim prepare-only run");
  const completeResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${created.id}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      status: "prepared",
      workerOutput: {
        status: "prepared",
        stage: "target_prepared",
        screenshotPath: `/tmp/nerva-queue-${created.id}.png`,
        targetName,
        ...(targetFallback.kind === "wechat_desktop_send" ? { targetVisibleTextConfirmation: "ocr" } : {})
      }
    })
  });
  assert.equal(completeResponse.status, 200, "target-check helper should complete prepare-only run");
  const prepared = await completeResponse.json();
  assert.equal(prepared.status, "prepared", "target-check helper should return prepared run");
  return prepared.id;
}

async function createInboundEmailInboxItem(subject, text) {
  const sourceAddress = `bridge-handled-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  const aliasResponse = await fetch(`${baseUrl}/api/connectors/email/forwarding-address`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sourceAddress })
  });
  assert.equal(aliasResponse.status, 200, "email forwarding alias setup should return 200");
  const aliasSetup = await aliasResponse.json();
  assert(aliasSetup.forwardingAlias, "email forwarding alias setup should return an alias");
  const inboundResponse = await fetch(`${baseUrl}/api/email/inbound`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-nerva-email-signature": process.env.NERVA_EMAIL_INBOUND_SECRET || "dev-inbound-secret"
    },
    body: JSON.stringify({
      providerMessageId: `bridge-handled-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
      to: aliasSetup.forwardingAlias,
      from: sourceAddress,
      subject,
      text
    })
  });
  assert.equal(inboundResponse.status, 200, "signed inbound email should create a real inbox item");
  const inbound = await inboundResponse.json();
  assert.equal(inbound.ok, true, "signed inbound email should be accepted");
  assert(inbound.inboxItemId, "inbound email should return the inbox item id");
  return inbound.inboxItemId;
}

const prepareFallback = {
  ...fallback,
  idempotencyKey: `queue-smoke-prepare-${Date.now()}`,
  payload: {
    text: `prepare smoke ${Date.now()}`
  }
};
const prepareResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: prepareFallback, queueOnly: true, prepareOnly: true })
});
assert.equal(prepareResponse.status, 202, "prepare-only local automation run should return 202");
const prepareCreated = await prepareResponse.json();
assert.equal(prepareCreated.status, "queued_for_bridge", "prepare-only run should wait for local bridge");
assert.equal(prepareCreated.prepareOnly, true, "prepare-only run should preserve mode for the bridge");

const prepareNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?runId=${encodeURIComponent(prepareCreated.id)}`);
assert.equal(prepareNextResponse.status, 200, "bridge should fetch the prepare-only run");
const prepareNext = await prepareNextResponse.json();
assert.equal(prepareNext.id, prepareCreated.id, "bridge prepare-only run should match the queued run");
assert.equal(prepareNext.prepareOnly, true, "bridge should know this run is prepare-only");

const prepareCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${prepareCreated.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "prepared",
    workerOutput: {
      status: "prepared",
      stage: "target_prepared",
      screenshotPath: "/tmp/nerva-queue-prepare.png",
      targetName: "Queue Test"
    }
  })
});
assert.equal(prepareCompleteResponse.status, 200, "bridge prepare completion should return 200");
const prepared = await prepareCompleteResponse.json();
assert.equal(prepared.status, "prepared", "prepare-only bridge completion should mark run prepared");
assert.equal(prepared.providerResultId, undefined, "prepare-only bridge completion must not create a provider result id");

const prepareSendResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: prepareFallback, queueOnly: true, targetCheckRunId: prepareCreated.id })
});
assert.equal(prepareSendResponse.status, 409, "real local sends must include explicit review confirmation");
const prepareSendBlocked = await prepareSendResponse.json();
assert.match(prepareSendBlocked.error, /review confirmation/i, "blocked real send should explain that explicit review confirmation is required");

const prepareSendMissingTargetResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: prepareFallback, queueOnly: true, reviewConfirmed: true })
});
assert.equal(prepareSendMissingTargetResponse.status, 409, "review-confirmed real local sends must still cite a prepared target-check run");
const prepareSendMissingTarget = await prepareSendMissingTargetResponse.json();
assert.match(prepareSendMissingTarget.error, /target-check/i, "blocked real send should explain that target-check evidence is required");

const prepareSendReadyResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: prepareFallback, queueOnly: true, targetCheckRunId: prepareCreated.id, reviewConfirmed: true })
});
assert.equal(prepareSendReadyResponse.status, 202, "a prepared target-check run should allow the later real send run");
const prepareSend = await prepareSendReadyResponse.json();
assert.equal(prepareSend.status, "queued_for_bridge", "real send after prepare-only should still queue normally");
const prepareSendNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=1&runId=${encodeURIComponent(prepareSend.id)}`);
assert.equal(prepareSendNextResponse.status, 200, "bridge should be able to claim the prepared real send run");
const prepareSendCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${prepareSend.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_prepare_send_result",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_prepare_send_result",
      stage: "sent_visible_ocr",
      visibleTextConfirmation: "ocr",
      screenshotPath: "/tmp/nerva-queue-prepare-send.png",
      targetName: "Queue Test"
    }
  })
});
assert.equal(prepareSendCompleteResponse.status, 200, "prepared real send smoke run should be completed before the smoke exits");
const prepareSendComplete = await prepareSendCompleteResponse.json();
assert.equal(prepareSendComplete.status, "completed", "prepared real send smoke run should not remain running");

const gatedPrepareFallback = {
  ...fallback,
  idempotencyKey: `queue-smoke-gated-prepare-${Date.now()}`,
  payload: { text: `gated prepare smoke ${Date.now()}` }
};
const gatedSendFallback = {
  ...fallback,
  idempotencyKey: `queue-smoke-gated-send-${Date.now()}`,
  payload: { text: `gated send smoke ${Date.now()}` }
};
const gatedPrepareResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: gatedPrepareFallback, queueOnly: true, prepareOnly: true })
});
assert.equal(gatedPrepareResponse.status, 202, "gated prepare-only run should queue");
const gatedPrepareCreated = await gatedPrepareResponse.json();
const gatedSendResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: gatedSendFallback, queueOnly: true, reviewConfirmed: true })
});
assert.equal(gatedSendResponse.status, 409, "gated real send should still require target-check evidence before queuing");
const gatedNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=0&runId=${encodeURIComponent(gatedPrepareCreated.id)}`);
assert.equal(gatedNextResponse.status, 200, "bridge should still fetch prepare-only runs when real sends are disabled");
const gatedNext = await gatedNextResponse.json();
assert.equal(gatedNext.id, gatedPrepareCreated.id, "bridge must not claim a real send run when allowSend is false");
assert.equal(gatedNext.prepareOnly, true, "bridge should only claim prepare-only work when real sends are disabled");
const gatedPrepareCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${gatedPrepareCreated.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "prepared",
    workerOutput: {
      status: "prepared",
      stage: "target_prepared",
      screenshotPath: "/tmp/nerva-queue-gated-prepare.png",
      targetName: "Queue Test"
    }
  })
});
assert.equal(gatedPrepareCompleteResponse.status, 200, "gated prepare-only run should be completed before the smoke exits");
const gatedPrepareComplete = await gatedPrepareCompleteResponse.json();
assert.equal(gatedPrepareComplete.status, "prepared", "gated prepare-only run should not remain running");

const createdResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback, queueOnly: true, targetCheckRunId: prepareCreated.id, reviewConfirmed: true })
});
assert.equal(createdResponse.status, 202, "queue-only local automation run should return 202");
const created = await createdResponse.json();
assert.equal(created.status, "queued_for_bridge", "queue-only run should wait for local bridge");
assert(created.id, "queued local automation run should have an id");

const nextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?runId=${encodeURIComponent(created.id)}`);
assert.equal(nextResponse.status, 200, "bridge should fetch the next queued local automation run");
const next = await nextResponse.json();
assert.equal(next.id, created.id, "bridge next run should match the queued run");
assert.equal(next.fallback.target.displayName, "Queue Test", "queued run should preserve the human-readable target");

const weakCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${created.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ status: "completed", providerResultId: "bridge_queue_smoke_result" })
});
assert.equal(weakCompleteResponse.status, 200, "bridge weak completion should still return a run object");
const weakComplete = await weakCompleteResponse.json();
assert.equal(weakComplete.status, "failed", "bridge completion without worker evidence must not mark the run completed");
assert.match(weakComplete.error || "", /worker evidence/i, "bridge weak completion should explain the missing evidence");

const wrongTargetFallback = {
  ...fallback,
  idempotencyKey: `queue-smoke-wrong-target-${Date.now()}`,
  target: {
    ...fallback.target,
    displayName: "Target Evidence Test"
  },
  payload: { text: `wrong target smoke ${Date.now()}` }
};
const wrongTargetCheckRunId = await createPreparedTargetCheck(wrongTargetFallback, "Target Evidence Test");
const wrongTargetResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: wrongTargetFallback, queueOnly: true, targetCheckRunId: wrongTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(wrongTargetResponse.status, 202, "wrong-target local automation run should queue");
const wrongTargetCreated = await wrongTargetResponse.json();
const wrongTargetNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=1&runId=${encodeURIComponent(wrongTargetCreated.id)}`);
assert.equal(wrongTargetNextResponse.status, 200, "bridge should claim the wrong-target test run");
const wrongTargetCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${wrongTargetCreated.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_wrong_target_result",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_wrong_target_result",
      stage: "sent_visible",
      screenshotPath: "/tmp/nerva-queue-wrong-target.png",
      targetName: "Different Conversation"
    }
  })
});
assert.equal(wrongTargetCompleteResponse.status, 200, "wrong-target bridge completion should still return a run object");
const wrongTargetComplete = await wrongTargetCompleteResponse.json();
assert.equal(wrongTargetComplete.status, "failed", "bridge completion with mismatched target evidence must not mark the run completed");
assert.match(wrongTargetComplete.error || "", /target/i, "wrong-target bridge completion should explain target evidence mismatch");

const noOcrFallback = {
  ...fallback,
  idempotencyKey: `queue-smoke-lark-no-ocr-${Date.now()}`,
  payload: { text: `lark no ocr smoke ${Date.now()}` }
};
const noOcrTargetCheckRunId = await createPreparedTargetCheck(noOcrFallback, "Queue Test");
const noOcrResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: noOcrFallback, queueOnly: true, targetCheckRunId: noOcrTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(noOcrResponse.status, 202, "Lark no-OCR local automation run should queue");
const noOcrCreated = await noOcrResponse.json();
const noOcrNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=1&runId=${encodeURIComponent(noOcrCreated.id)}`);
assert.equal(noOcrNextResponse.status, 200, "bridge should claim the Lark no-OCR test run");
const noOcrCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${noOcrCreated.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_lark_no_ocr",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_lark_no_ocr",
      stage: "sent_visible",
      screenshotPath: "/tmp/nerva-queue-lark-no-ocr.png",
      targetName: "Queue Test"
    }
  })
});
assert.equal(noOcrCompleteResponse.status, 200, "Lark completion without OCR evidence should still return a run object");
const noOcrComplete = await noOcrCompleteResponse.json();
assert.equal(noOcrComplete.status, "failed", "Lark desktop fallback must not complete without OCR visible confirmation");
assert.match(noOcrComplete.error || "", /OCR visible confirmation/i, "Lark no-OCR failure should explain the required evidence");

const retryFallback = {
  ...fallback,
  idempotencyKey: `queue-smoke-retry-${Date.now()}`
};
const retryTargetCheckRunId = await createPreparedTargetCheck(retryFallback, "Queue Test");
const retryResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: retryFallback, queueOnly: true, targetCheckRunId: retryTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(retryResponse.status, 202, "retry queue-only local automation run should return 202");
const retryCreated = await retryResponse.json();
const retryNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?runId=${encodeURIComponent(retryCreated.id)}`);
assert.equal(retryNextResponse.status, 200, "bridge should fetch the retry queued local automation run");
const retryNext = await retryNextResponse.json();
assert.equal(retryNext.id, retryCreated.id, "bridge retry next run should match the queued run");

const completeResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${retryCreated.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_smoke_result",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_smoke_result",
      stage: "sent_visible_ocr",
      visibleTextConfirmation: "ocr",
      screenshotPath: "/tmp/nerva-queue-smoke.png",
      targetName: "Queue Test"
    }
  })
});
assert.equal(completeResponse.status, 200, "bridge completion should return 200");
const completed = await completeResponse.json();
assert.equal(completed.status, "completed", "bridge completion should mark run completed");
assert.equal(completed.providerResultId, "bridge_queue_smoke_result", "bridge completion should preserve provider result id");

const dedupedResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: retryFallback, queueOnly: true, targetCheckRunId: retryTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(dedupedResponse.status, 200, "completed local automation idempotency key should not queue another run");
const deduped = await dedupedResponse.json();
assert.equal(deduped.status, "completed", "deduped local automation run should report completed");
assert.equal(deduped.providerResultId, "bridge_queue_smoke_result", "deduped local automation should reuse the provider result id");
assert.equal(deduped.workerOutput?.deduped, true, "deduped local automation should declare it did not execute again");

const dedupedInboxItemId = await createInboundEmailInboxItem(
  `Bridge deduped handled state ${Date.now()}`,
  "A deduped local automation completion should still close the source inbox item when the retry carries inboxItemId."
);
let inboxAfterDedupedInbound = await fetch(`${baseUrl}/api/inbox`).then((response) => response.json());
assert(inboxAfterDedupedInbound.some((item) => item.id === dedupedInboxItemId), "deduped retry source item should be visible before replay");
const dedupedHandledFallback = {
  ...retryFallback,
  target: {
    ...retryFallback.target,
    inboxItemId: dedupedInboxItemId
  }
};
const dedupedHandledResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: dedupedHandledFallback, queueOnly: true, targetCheckRunId: retryTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(dedupedHandledResponse.status, 200, "deduped local automation with inbox item should return completed");
const dedupedHandled = await dedupedHandledResponse.json();
assert.equal(dedupedHandled.status, "completed", "deduped local automation with inbox item should remain completed");
inboxAfterDedupedInbound = await fetch(`${baseUrl}/api/inbox`).then((response) => response.json());
assert(!inboxAfterDedupedInbound.some((item) => item.id === dedupedInboxItemId), "deduped local automation completion should remove the source inbox item from active inbox");

const inboundSubject = `Bridge handled state ${Date.now()}`;
const inbound = {
  inboxItemId: await createInboundEmailInboxItem(
    inboundSubject,
    "This item should be marked handled only after local automation completion evidence is accepted."
  )
};
let inboxAfterInbound = await fetch(`${baseUrl}/api/inbox`).then((response) => response.json());
assert(inboxAfterInbound.some((item) => item.id === inbound.inboxItemId), "inbound item should be visible before local automation send completion");

const handledFallback = {
  ...fallback,
  actionId: "action-lark-target-chat",
  idempotencyKey: `queue-smoke-handled-${Date.now()}`,
  target: {
    ...fallback.target,
    displayName: "Handled State Test",
    inboxItemId: inbound.inboxItemId
  },
  payload: {
    text: `handled state smoke ${Date.now()}`
  }
};
const handledTargetCheckRunId = await createPreparedTargetCheck(handledFallback, "Handled State Test");
const handledRunResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: handledFallback, queueOnly: true, targetCheckRunId: handledTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(handledRunResponse.status, 202, "handled-state local automation run should queue");
const handledRun = await handledRunResponse.json();
const handledNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=1&runId=${encodeURIComponent(handledRun.id)}`);
assert.equal(handledNextResponse.status, 200, "bridge should claim the handled-state run");
const handledNext = await handledNextResponse.json();
assert.equal(handledNext.id, handledRun.id, "bridge should claim the requested handled-state run id");
const handledCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${handledRun.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_handled_result",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_handled_result",
      stage: "sent_visible_ocr",
      visibleTextConfirmation: "ocr",
      screenshotPath: "/tmp/nerva-queue-handled.png",
      targetName: "Handled State Test"
    }
  })
});
assert.equal(handledCompleteResponse.status, 200, "handled-state bridge completion should return 200");
const handledComplete = await handledCompleteResponse.json();
assert.equal(handledComplete.status, "completed", "handled-state bridge completion should mark run completed");
inboxAfterInbound = await fetch(`${baseUrl}/api/inbox`).then((response) => response.json());
assert(!inboxAfterInbound.some((item) => item.id === inbound.inboxItemId), "local automation completion should remove the source inbox item from active inbox");
const activityAfterHandled = await fetch(`${baseUrl}/api/activity`).then((response) => response.json());
assert(activityAfterHandled.some((entry) => entry.action === "handled_after_send" && entry.ref === inbound.inboxItemId), "local automation completion should audit handled-after-send for the source inbox item");

const wechatTargetCheckRunId = await createPreparedTargetCheck(wechatFallback, "WeChat Queue Test");
const wechatWeakPrepareResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: { ...wechatFallback, idempotencyKey: `queue-smoke-wechat-weak-prepare-${Date.now()}` }, queueOnly: true, prepareOnly: true })
});
assert.equal(wechatWeakPrepareResponse.status, 202, "WeChat weak target-check should queue before evidence validation");
const wechatWeakPrepare = await wechatWeakPrepareResponse.json();
const wechatWeakPrepareCompleteResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${wechatWeakPrepare.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "prepared",
    workerOutput: {
      status: "prepared",
      stage: "target_prepared",
      screenshotPath: "/tmp/nerva-queue-wechat-weak-prepare.png",
      targetName: "WeChat Queue Test"
    }
  })
});
assert.equal(wechatWeakPrepareCompleteResponse.status, 200, "WeChat weak target-check completion should return a run object");
const wechatWeakPrepareComplete = await wechatWeakPrepareCompleteResponse.json();
assert.equal(wechatWeakPrepareComplete.status, "failed", "WeChat target-check must fail without OCR-confirmed visible target name");
assert.match(wechatWeakPrepareComplete.error || "", /target-check evidence requires OCR/i, "WeChat weak target-check failure should explain OCR target confirmation");
const wechatRunResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: wechatFallback, queueOnly: true, targetCheckRunId: wechatTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(wechatRunResponse.status, 202, "WeChat desktop fallback should queue after target-check evidence");
const wechatRun = await wechatRunResponse.json();
const wechatNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=1&runId=${encodeURIComponent(wechatRun.id)}`);
assert.equal(wechatNextResponse.status, 200, "bridge should claim WeChat fallback run");
const wechatNoOcrResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${wechatRun.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_wechat_no_ocr",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_wechat_no_ocr",
      stage: "sent_visible",
      screenshotPath: "/tmp/nerva-queue-wechat-no-ocr.png",
      targetName: "WeChat Queue Test"
    }
  })
});
assert.equal(wechatNoOcrResponse.status, 200, "WeChat completion without OCR evidence should still return a run object");
const wechatNoOcr = await wechatNoOcrResponse.json();
assert.equal(wechatNoOcr.status, "failed", "WeChat desktop fallback must not complete without OCR visible confirmation");
assert.match(wechatNoOcr.error || "", /OCR visible confirmation/i, "WeChat no-OCR failure should explain the required evidence");

const wechatRetryFallback = {
  ...wechatFallback,
  idempotencyKey: `queue-smoke-wechat-retry-${Date.now()}`
};
const wechatRetryTargetCheckRunId = await createPreparedTargetCheck(wechatRetryFallback, "WeChat Queue Test");
const wechatRetryResponse = await fetch(`${baseUrl}/api/local-automation/runs`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ fallback: wechatRetryFallback, queueOnly: true, targetCheckRunId: wechatRetryTargetCheckRunId, reviewConfirmed: true })
});
assert.equal(wechatRetryResponse.status, 202, "WeChat desktop fallback retry should queue after target-check evidence");
const wechatRetry = await wechatRetryResponse.json();
const wechatRetryNextResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next?allowSend=1&runId=${encodeURIComponent(wechatRetry.id)}`);
assert.equal(wechatRetryNextResponse.status, 200, "bridge should claim WeChat retry run");
const wechatOcrResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/${wechatRetry.id}/complete`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    status: "completed",
    providerResultId: "bridge_queue_wechat_ocr",
    workerOutput: {
      status: "completed",
      providerResultId: "bridge_queue_wechat_ocr",
      stage: "sent_visible_ocr",
      visibleTextConfirmation: "ocr",
      screenshotPath: "/tmp/nerva-queue-wechat-ocr.png",
      targetName: "WeChat Queue Test",
      targetVisibleTextConfirmation: "ocr"
    }
  })
});
assert.equal(wechatOcrResponse.status, 200, "WeChat completion with OCR evidence should return 200");
const wechatOcr = await wechatOcrResponse.json();
assert.equal(wechatOcr.status, "completed", "WeChat desktop fallback should complete with OCR visible confirmation");
assert.equal(wechatOcr.providerResultId, "bridge_queue_wechat_ocr", "WeChat OCR completion should preserve provider result id");

const emptyResponse = await fetch(`${baseUrl}/api/bridge/local-automation/runs/next`);
assert([200, 204].includes(emptyResponse.status), "bridge next run should return empty after completion");
if (emptyResponse.status === 200) {
  const empty = await emptyResponse.json();
  assert.notEqual(empty.id, created.id, "completed run should not be delivered again");
}

assert.equal(packageJson.scripts["smoke:bridge-local-automation"], "node scripts/smoke-bridge-local-automation-queue.mjs", "package script should expose bridge local automation smoke");
assert.equal(packageJson.scripts["e2e:local-fallback"], "node scripts/e2e-local-fallback.mjs", "package script should expose explicit local fallback E2E verification");
assert.equal(packageJson.scripts["e2e:local-fallback-paired"], "node scripts/e2e-local-fallback-paired.mjs", "package script should expose paired Lark + WeChat local fallback E2E verification");
assert.equal(packageJson.scripts["e2e:wechat-target-check"], "NERVA_E2E_PROVIDER=wechat node scripts/e2e-local-fallback.mjs", "package script should expose a WeChat target-check-only E2E command");
assert.equal(packageJson.scripts["e2e:lark-target-check"], "NERVA_E2E_PROVIDER=lark node scripts/e2e-local-fallback.mjs", "package script should expose a Lark target-check-only E2E command");
assert(!packageJson.scripts["e2e:wechat-target-check"].includes("NERVA_E2E_REAL_SEND=1"), "WeChat target-check script must not enable real sends by default");
assert(!packageJson.scripts["e2e:lark-target-check"].includes("NERVA_E2E_REAL_SEND=1"), "Lark target-check script must not enable real sends by default");
assert(e2eScript.includes("NERVA_E2E_REAL_SEND=1"), "local fallback E2E should require an explicit real-send opt-in");
assert(e2eScript.includes("NERVA_E2E_TEXT is required for real-send E2E"), "local fallback E2E should require explicit text for real desktop sends");
assert(e2eScript.includes("NERVA_E2E_CONFIRM_TARGET"), "local fallback E2E should require a second target-name confirmation for real desktop sends");
assert(e2eScript.includes("prepareOnly:true"), "local fallback E2E should target-check before any real send");
assert(e2eScript.includes("targetCheckRun"), "real-send local fallback E2E should run a named target-check before sending");
assert(e2eScript.includes("sendRun"), "real-send local fallback E2E should create a separate send run after target-check");
assert(e2eScript.includes("reviewConfirmed: true"), "real-send local fallback E2E should pass explicit review confirmation to the backend");
assert(e2eScript.indexOf("targetCheckRun") < e2eScript.indexOf("sendRun"), "local fallback E2E should check the target before queuing the send run");
assert(e2eScript.includes("NERVA_E2E_TARGET_NAME"), "local fallback E2E should require a human-readable target name");
assert(e2eScript.includes("NERVA_BRIDGE_RUN_ID"), "local fallback E2E should make the bridge claim the run it just created");
assert(e2eScript.includes("waitForFinalRun"), "local fallback E2E should poll the server run state so it works with a continuous worker online");
assert(e2eScript.includes("NERVA_E2E_RUN_TIMEOUT_MS"), "local fallback E2E final-state polling should have a configurable timeout");
assert(e2eScript.includes("workerOutput?.targetName"), "local fallback E2E should assert target-name evidence from the desktop worker");
assert(e2eScript.includes("verifiedTargetName"), "local fallback E2E output should include the verified desktop target name");
assert(executorSource.includes("targetVisibleTextConfirmation"), "local RPA executor should return OCR target-name confirmation for coordinate-search target checks");
assert(serverStore.includes("WeChat target-check evidence requires OCR confirmation"), "server should reject WeChat target checks without OCR-confirmed visible target evidence");
assert(pairedE2eScript.includes("NERVA_E2E_LARK_TARGET_NAME"), "paired E2E should require a Lark target name");
assert(pairedE2eScript.includes("NERVA_E2E_WECHAT_TARGET_NAME"), "paired E2E should require a WeChat target name");
assert(pairedE2eScript.includes("NERVA_E2E_LARK_TEXT"), "paired E2E should require explicit Lark text for real sends");
assert(pairedE2eScript.includes("NERVA_E2E_WECHAT_TEXT"), "paired E2E should require explicit WeChat text for real sends");
assert(pairedE2eScript.includes("NERVA_E2E_LARK_CONFIRM_TARGET"), "paired E2E should require a second Lark target confirmation for real sends");
assert(pairedE2eScript.includes("NERVA_E2E_WECHAT_CONFIRM_TARGET"), "paired E2E should require a second WeChat target confirmation for real sends");
assert(pairedE2eScript.includes("scripts/e2e-local-fallback.mjs"), "paired E2E should reuse the single-provider target-check and send verifier");
assert(serverStore.includes("nextLocalAutomationRunForBridge"), "server should expose queued local automation runs to bridge");
assert(serverStore.includes("reviewConfirmed"), "server should require explicit user review confirmation before real desktop send runs");
assert(serverStore.includes("Local automation desktop sends require explicit review confirmation"), "server should explain missing review confirmation before local desktop sends");
assert(serverStore.includes("completeLocalAutomationRunFromBridge"), "server should let bridge complete local automation runs");
assert(serverStore.includes("input.runId"), "server should let the bridge claim a specific queued run id");
assert(serverStore.includes("input.allowSend !== false || item.prepareOnly === true"), "server should not let a bridge with real sends disabled claim send runs");
assert(serverStore.includes("cleanupStaleLocalAutomationRuns"), "server should clean up stale running local automation runs so bridge status does not stay stuck");
assert(serverStore.includes("NERVA_LOCAL_AUTOMATION_RUNNING_STALE_MS"), "stale local automation cleanup should have a configurable threshold");
assert(bridgeWorker.includes("const serverRun = await completeResponse.json()"), "bridge worker should read the server's final completion state");
assert(bridgeWorker.includes("serverRun.status === \"completed\""), "bridge worker should report completed only when the server accepted completion evidence");
assert(bridgeWorker.includes('run.prepareOnly'), "bridge worker should preserve prepare-only mode from queued runs");
assert(bridgeWorker.includes('"--prepare-only"'), "bridge worker should call the executor prepare-only mode for target checks");
assert(bridgeWorker.includes("allowSendParam"), "bridge worker should pass real-send capability when polling for work");
assert(bridgeWorker.includes("NERVA_BRIDGE_RUN_ID"), "bridge worker should support claiming a specific queued run");

console.log("bridge local automation queue smoke passed");
