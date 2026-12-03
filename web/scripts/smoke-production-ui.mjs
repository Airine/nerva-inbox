import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

// Execute actual non-rendering UI functions without making network requests.
// This complements, but does not replace, browser acceptance testing.
const source = await readFile(new URL("../app/prototype-client.jsx", import.meta.url), "utf8");
const parsed = ts.createSourceFile("prototype-client.jsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
assert.equal(parsed.parseDiagnostics.length, 0, "JSX must parse");

function implementation(name) {
  const matches = [];
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) matches.push(`(${node.getText(parsed)})`);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) {
      matches.push(`(${node.initializer.getText(parsed)})`);
    }
    ts.forEachChild(node, visit);
  }
  visit(parsed);
  assert.equal(matches.length, 1, `Expected one implementation of ${name}`);
  return matches[0];
}

function evaluate(name, globals = {}) {
  return vm.runInNewContext(implementation(name), { URL, URLSearchParams, Headers, Request, ...globals });
}

function browser(href, storedToken = "", denyStorage = false) {
  const calls = [];
  const storage = new Map(storedToken ? [["nerva-access-token", storedToken]] : []);
  const window = {
    location: new URL(href),
    history: { state:{ view:"inbox", __NA:true }, replaceState(state, _title, url) {
      assert.equal(state, null, "Do not copy Next's internal marker and bypass router synchronization");
      window.location = new URL(url, window.location.origin);
    } },
    sessionStorage: {
      getItem(key) { if (denyStorage) throw new Error("Storage denied"); return storage.get(key) || null; },
      setItem(key, value) { if (denyStorage) throw new Error("Storage denied"); storage.set(key, value); }
    },
    fetch(input, init) { calls.push({ input, init }); return Promise.resolve({ ok:true }); }
  };
  return { window, calls, storage };
}

{
  const env = browser("https://inbox.example/?token=private-test-token&view=inbox#detail");
  assert.equal(evaluate("installAccessTokenFetch", env)(), "private-test-token");
  assert.equal(env.window.location.href, "https://inbox.example/?view=inbox#detail");
  assert.equal(env.window.__nervaCleanAccessURL, "/?view=inbox#detail", "Keep the clean canonical URL for post-hydration router synchronization");
  assert.equal(env.storage.get("nerva-access-token"), "private-test-token");
  await env.window.fetch("/api/inbox?token=obsolete&limit=5", { headers:{ "content-type":"application/json" } });
  assert.equal(env.calls[0].input, "/api/inbox?limit=5");
  assert.equal(env.calls[0].init.headers.get("x-nerva-token"), "private-test-token");
  assert.equal(env.calls[0].init.headers.get("content-type"), "application/json");
  assert.equal(env.calls[0].init.redirect, "error", "Never forward the custom auth header through a redirect");
  assert.equal(env.calls[0].init.referrerPolicy, "no-referrer");
  await env.window.fetch("https://third-party.example/api/inbox");
  assert.equal(env.calls[1].init, undefined, "Do not attach credentials to third parties");
  await env.window.fetch(new Request("https://inbox.example/api/tasks/task-1", {
    method:"PATCH", body:'{"status":"done"}', headers:{ "content-type":"application/json", "x-original":"yes" }
  }), { headers:{ "x-added":"yes" } });
  const forwarded = env.calls[2].input;
  assert(forwarded instanceof Request);
  assert.equal(forwarded.headers.get("x-nerva-token"), "private-test-token");
  assert.equal(forwarded.headers.get("x-original"), "yes");
  assert.equal(forwarded.headers.get("x-added"), "yes");
  assert.equal(forwarded.method, "PATCH");
  assert.equal(await forwarded.text(), '{"status":"done"}');
  assert.equal(evaluate("installAccessTokenFetch", env)(), "private-test-token", "Repeated initialization keeps access");
  const reloaded = browser(env.window.location.href, env.storage.get("nerva-access-token"));
  assert.equal(evaluate("installAccessTokenFetch", reloaded)(), "private-test-token", "Reload keeps tab-scoped access");
  const lockedStorage = browser("https://inbox.example/?token=memory-only", "", true);
  assert.equal(evaluate("installAccessTokenFetch", lockedStorage)(), "memory-only");
  assert.equal(lockedStorage.window.location.search, "", "Scrub URL even when storage is blocked");
  const fragment = browser("https://inbox.example/?view=inbox#token=fragment-private&tab=work");
  assert.equal(evaluate("installAccessTokenFetch", fragment)(), "fragment-private");
  assert.equal(fragment.window.location.href, "https://inbox.example/?view=inbox#tab=work");
  assert.equal(fragment.storage.get("nerva-access-token"), "fragment-private");
  assert.equal(fragment.window.__nervaCleanAccessURL, "/?view=inbox#tab=work");
}

for (const valid of [true, false]) {
  const env = browser("https://inbox.example/", "existing-access");
  env.window.__nervaAccessToken = "existing-access";
  const unlock = evaluate("authenticateAccessToken", {
    window:env.window, readApiResponse:evaluate("readApiResponse"),
    fetch:async (url, init)=>{
      assert.equal(url, "/api/bridge/status", "Credentials must not be put in a URL");
      assert.equal(env.window.__nervaAccessToken, "entered-access");
      assert.equal(init.cache, "no-store");
      return { ok:valid, status:valid?200:401, json:async ()=>({ bridgeId:"local-bridge", status:"offline" }) };
    }
  });
  if (valid) {
    assert.equal(await unlock(" entered-access "), "entered-access");
    assert.equal(env.storage.get("nerva-access-token"), "entered-access");
  } else {
    await assert.rejects(unlock(" entered-access "), /Access was denied/);
    assert.equal(env.storage.get("nerva-access-token"), "existing-access", "Failed unlock must not overwrite persisted access");
    assert.equal(env.window.__nervaAccessToken, "existing-access");
  }
}
{
  const env = browser("https://inbox.example/");
  const unlock = evaluate("authenticateAccessToken", {
    window:env.window, readApiResponse:evaluate("readApiResponse"),
    fetch:async ()=>({ ok:true, json:async ()=>({ bridgeId:"demo-bridge", status:"demo" }) })
  });
  await assert.rejects(unlock("wrong-development-token"), /Access was denied/, "Demo fallback must not count as valid authentication");
}

const message = { id:"email-1", source:"email", subject:"Real message" };
{
  const notices = [];
  const send = evaluate("sendDraftReply", {
    sending:false, sent:false, sendLockRef:{ current:false }, supportsDraftSend:false,
    app:{ toast:notice=>notices.push(notice), confirmSend:()=>assert.fail("Unsupported source was marked sent") },
    fetch:()=>assert.fail("Unsupported source triggered an outbound request")
  });
  await send();
  assert.equal(notices[0].title, "Sending unavailable");
}

for (const receipt of [undefined, "provider-receipt-1"]) {
  const sent = [];
  const handled = [];
  const failures = [];
  const send = evaluate("sendDraftReply", {
    sending:false, sent:false, sendLockRef:{ current:false }, supportsDraftSend:true,
    m:{ ...message, source:"lark", connectorContext:{ chatId:"chat-1" } }, text:"Reviewed draft",
    setSending:()=>{}, setSent:value=>sent.push(value), larkDraftTargetLabel:"Test chat", agentRuntimeRun:null,
    app:{ confirmSend:async (...args)=>handled.push(args), refreshActivity:async ()=>{} },
    handleConnectorActionFailure:async error=>failures.push(error),
    fetch:async (_url, init)=>{
      assert.equal(JSON.parse(init.body).payload.text, "Reviewed draft");
      return { ok:true, json:async ()=>({ providerResultId:receipt }) };
    }
  });
  await send();
  assert.equal(sent.length, receipt ? 1 : 0, "Missing receipts cannot claim a completed send");
  assert.equal(handled.length, receipt ? 1 : 0, "Missing receipts cannot remove inbox items");
  assert.equal(failures.length, receipt ? 0 : 1);
}

{
  const notices = [];
  const confirm = evaluate("confirmSend", {
    toast:notice=>notices.push(notice), fetch:()=>assert.fail("Unconfirmed send changed backend state"),
    setMsgState:()=>assert.fail("Unconfirmed send changed frontend state")
  });
  assert.equal(await confirm(message), false);
  assert.equal(notices[0].title, "Send result unconfirmed");
  const remove = evaluate("removeMsg", {
    toast:notice=>notices.push(notice), setRemoved:()=>assert.fail("Unavailable action hid a message"),
    fetch:()=>assert.fail("Unavailable action called API")
  });
  await remove(message, "Snoozed until tomorrow");
  assert.equal(notices[1].title, "Action unavailable");
}

{
  let state = { "task-1":"todo" };
  const update = evaluate("setTaskStatus", {
    setTaskState:fn=>{ state = fn(state); }, fetch:async ()=>({ ok:false }), refreshTasks:async ()=>{}
  });
  assert.equal(await update("task-1", "done"), null);
  assert.equal(state["task-1"], undefined, "Failed mutation must roll back its optimistic UI overlay");
}

function inboxActions(response) {
  const calls = [];
  const notices = [];
  const refreshes = [];
  const navigations = [];
  const restored = [];
  let removed = {};
  let tasks = [];
  let details = { [message.id]:message };
  const globals = {
    readApiResponse:evaluate("readApiResponse"),
    fetch:async (url, init)=>{ calls.push({ url, init }); return response; },
    toast:notice=>notices.push(notice),
    setRemoved:update=>{ removed = typeof update === "function" ? update(removed) : update; },
    setTaskItems:update=>{ tasks = update(tasks); },
    setDetailItems:update=>{ details = update(details); },
    refreshInbox:async ()=>refreshes.push("inbox"),
    refreshTasks:async ()=>refreshes.push("tasks"),
    refreshActivity:async ()=>refreshes.push("activity"),
    nav:page=>navigations.push(page), route:{ page:"detail" },
    restoreMsg:async item=>restored.push(item.id)
  };
  return { globals, calls, notices, refreshes, navigations, restored,
    get removed() { return removed; }, get tasks() { return tasks; }, get details() { return details; }
  };
}

for (const name of ["convertToTask", "snoozeMsg", "restoreMsg", "removeMsg"]) {
  const env = inboxActions({ ok:false, status:503 });
  const result = await evaluate(name, env.globals)(message, "Archived");
  assert(!result, `${name} must report failed requests`);
  assert.equal(Object.keys(env.removed).length, 0, `${name} must not hide a message on request failure`);
  assert.equal(env.tasks.length, 0, `${name} must not invent a task`);
  assert.equal(env.navigations.length, 0, `${name} must keep the current view on failure`);
  assert.equal(env.refreshes.length, 0);
  assert.equal(env.notices[0].tone, "danger");
}

{
  const task = { id:"task-1", title:message.subject, sourceInboxItemId:message.id, status:"todo" };
  const env = inboxActions({ ok:true, json:async ()=>task });
  const create = evaluate("convertToTask", env.globals);
  assert.equal((await create(message)).id, task.id);
  await create(message);
  assert.equal(env.calls[0].url, "/api/tasks");
  assert.equal(env.calls[0].init.method, "POST");
  assert.equal(JSON.parse(env.calls[0].init.body).inboxItemId, message.id);
  assert.equal(env.tasks.length, 1, "Idempotent API results must not produce duplicate task cards");
  assert.equal(env.removed[message.id], true);
  assert.deepEqual(env.refreshes, ["tasks", "inbox", "activity", "tasks", "inbox", "activity"]);
  assert.deepEqual(env.navigations, ["tasks", "tasks"]);
}

{
  const env = inboxActions({ ok:true, json:async ()=>({ ok:true }) });
  const before = Date.now();
  assert.equal(await evaluate("snoozeMsg", env.globals)(message), true);
  const until = Date.parse(JSON.parse(env.calls[0].init.body).until);
  assert(until >= before + 3600000 && until <= Date.now() + 3600000, "Snooze must persist an absolute one-hour deadline");
  assert.equal(env.calls[0].url, `/api/inbox/${message.id}/snooze`);
  assert.equal(env.removed[message.id], true);
  assert.deepEqual(env.navigations, ["inbox"]);
  assert.match(env.notices[0].body, /No notification/);
  await env.notices[0].undo();
  assert.deepEqual(env.restored, [message.id]);
}

{
  const env = inboxActions({ ok:true, status:204 });
  assert.equal(await evaluate("removeMsg", env.globals)(message, "Archived"), true);
  assert.equal(env.removed[message.id], true);
  await env.notices[0].undo();
  assert.deepEqual(env.restored, [message.id], "Archive undo must restore server state");
  assert.deepEqual(env.navigations, ["inbox"]);
}

{
  const env = inboxActions({ ok:true, json:async ()=>({ ok:true }) });
  env.globals.setRemoved({ [message.id]:true });
  assert.equal(await evaluate("restoreMsg", env.globals)(message), true);
  assert.equal(env.calls[0].url, `/api/inbox/${message.id}/restore`);
  assert.equal(env.removed[message.id], undefined);
  assert.equal(env.details[message.id], undefined, "Restored item must not retain stale archived detail state");
  assert.match(env.notices[0].body, /does not undo any external action/);
}

{
  let removed = { [message.id]:true };
  const refresh = evaluate("refreshInbox", {
    React:{ useCallback:callback=>callback }, readApiResponse:evaluate("readApiResponse"),
    fetch:async ()=>({ ok:true, json:async ()=>[message] }),
    setInboxLoading:()=>{}, setInboxItems:()=>{}, setLoadErrors:()=>{}, setRemoved:value=>{ removed = value; }
  });
  await refresh();
  assert.equal(removed[message.id], undefined, "Expired snoozes returned by the server must reappear, not stay hidden by old UI state");
}

{
  let payload;
  const sync = evaluate("syncConnector", {
    React:{ useCallback:callback=>callback }, refreshInbox:async ()=>{}, refreshActivity:async ()=>{}, refreshConnectors:async ()=>{},
    fetch:async (_url, init)=>{ payload = JSON.parse(init.body); return { ok:true, json:async ()=>({}) }; }
  });
  await sync("email");
  assert.equal(payload.strict, true);
  await sync("email", { strict:false });
  assert.equal(payload.strict, true, "UI cannot fall back to synthetic successful syncs");
  const read = evaluate("readApiResponse");
  await assert.rejects(read({ ok:false, status:503 }), /503/);
  await assert.rejects(read({ ok:false, status:401 }), /Access was denied/);
}

assert(!source.includes('app.confirmSend(m);'), "No quick action may invent a send receipt");
assert(!source.includes('title:"Converted to task"'));
assert(!source.includes('title:"Muted this sender"'));
assert(!source.includes('title:"Exported audit log"'));
assert(!source.includes('src={`/api/local-automation'), "Protected evidence must load with auth headers, not raw image URLs");
assert(source.includes('app.convertToTask(m)'));
assert(source.includes('"Snooze for 1 hour"'));
assert(source.includes('t.sourceInboxItemId || t.from'));
assert(source.includes('label="Block / mute unavailable"'));
assert(source.includes('if (!canDraft || manualDraft)'));
assert(!source.includes('|| app.data.messages[0]'), "Missing detail IDs must not substitute another message");
assert(!source.includes('Agent active'), "Unverified runtime presence must not appear as active");
assert(!source.includes('Drafted & ready'), "Connector grouping is not evidence that a draft exists");
assert(!source.includes('Ready — confirm to send'), "Confirm grouping must not imply a send-ready draft exists");
assert(!source.includes('"Automated"'), "Missing contact metadata must not imply an automated sender");
assert(!source.includes('Waiting for live connector data'), "Loaded archived source must not inherit a stale loading judgement");
assert.match(evaluate("EMPTY_MESSAGE").judgement, /No separate model justification/);
{
  const label = evaluate("messageSenderLabel", { DATA:{ sources:{ email:{ label:"Email" } } } });
  assert.equal(label({ source:"email", from:null, connectorContext:{ sender:"sender@example.test" } }), "sender@example.test");
  assert.equal(label({ source:"email", from:{ name:"Legacy contact" }, connectorContext:{ sender:"Actual sender" } }), "Actual sender");
  assert.equal(label({ source:"email", from:{ name:"Known contact" } }), "Known contact");
  assert.equal(label({ source:"email", from:null }), "Email");
  assert.equal(label({ source:"unknown", from:null }), "Source message");
}
assert(!source.includes('Preferences applied'), "Static checklist is not evidence of runtime behavior");
assert(!source.includes('onClick={()=>setLevel(l.id)}'), "Local-only autonomy selection must not masquerade as enforced policy");
assert(source.includes('id="workspace-access-token" type="password"'));
assert(source.includes('Enter the owner access token here, not in the page URL.'));
assert.equal(evaluate("normalizeAudit")({ action:"read", when:"now" }).when, "Unknown time", "Persisted 'now' is not timestamp evidence");
assert.match(evaluate("routingJudgement")({ source:"email" }), /No separate model justification/);
for (const value of Object.values(evaluate("sources"))) assert.equal(value.connected, false, "Never preseed connected accounts in the UI");
for (const [status, connected, expected] of [["unknown", true, false], ["ready", false, false], ["ready", true, true]]) {
  const ready = evaluate("sourceReady", {
    isComingSoonSource:()=>false, conn:{ rss:connected }, statuses:{ rss:{ readiness:{ feed:{ status } } } },
    readinessRows:evaluate("readinessRows")
  });
  assert.equal(ready("rss"), expected, "Readiness requires confirmed status, not absence of a known error");
}
console.log("production UI checks passed (auth isolation, send receipts, tasks, snooze/restore, strict sync, failed mutations)");
