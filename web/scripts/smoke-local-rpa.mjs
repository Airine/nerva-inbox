import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
const root = process.cwd();
const executorPath = join(root, "scripts/local-rpa-executor.mjs");
const packageJson = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const serverStore = await readFile(join(root, "lib/server-store.ts"), "utf8");
const executorSource = await readFile(executorPath, "utf8");
const doctorSource = await readFile(join(root, "scripts/doctor-local-fallback.mjs"), "utf8");
const pairedE2eSource = await readFile(join(root, "scripts/e2e-local-fallback-paired.mjs"), "utf8");

const fallback = {
  kind: "lark_desktop_send",
  provider: "lark",
  reason: "OpenAPI blocked this external direct message",
  label: "Send with local Feishu app",
  bridgeRequired: true,
  skill: "local_desktop_messaging",
  target: {
    chatId: "oc_test",
    userId: "ou_test",
    chatType: "p2p",
    displayName: "Hans"
  },
  payload: {
    text: "hello from dry run"
  },
  instructions: ["Open Feishu", "Find Hans", "Paste", "Send once"]
};

await assert.rejects(
  runExecutor(JSON.stringify(fallback)),
  /Local RPA real send is disabled/,
  "local RPA executor should fail closed unless real desktop sends are explicitly enabled"
);

await assert.rejects(
  runExecutor(JSON.stringify({ ...fallback, payload: { text: "" } })),
  /payload\.text is required/,
  "local RPA executor should reject empty sends"
);

const preflight = JSON.parse((await runExecutor("", {}, ["--preflight"])).stdout);
assert.match(preflight.status, /^(ready|blocked)$/, "local RPA preflight should return structured readiness");
assert(Array.isArray(preflight.checks), "local RPA preflight should return readiness checks");
assert(!("dryRun" in preflight), "local RPA preflight must not advertise dry-run sends");
assert.equal(preflight.allowSend, false, "local RPA preflight should default to real-send disabled");
assert(preflight.checks.some((check) => check.id === "wechat_ocr"), "local RPA preflight should report WeChat OCR readiness");
assert("ocrAvailable" in preflight.providers.wechat, "local RPA preflight should expose WeChat OCR availability");
assert(Array.isArray(preflight.providers.wechat.ocrLanguages), "local RPA preflight should expose installed OCR languages");
assert("cjkOcrAvailable" in preflight.providers.wechat, "local RPA preflight should expose Chinese/CJK OCR availability");
const realSendPreflight = JSON.parse((await runExecutor("", { NERVA_LOCAL_RPA_ALLOW_SEND: "1" }, ["--preflight"])).stdout);
assert.equal(realSendPreflight.allowSend, true, "local RPA preflight should report real-send enabled only when NERVA_LOCAL_RPA_ALLOW_SEND=1");
assert(
  realSendPreflight.checks.some((check) => check.id === "allow_send" && check.status === "ready"),
  "local RPA preflight should expose allow_send ready when real desktop sends are explicitly enabled"
);
assert(
  executorSource.includes("tesseract --version") || executorSource.includes('execFileAsync("tesseract", ["--version"]'),
  "local RPA preflight should check the same Tesseract dependency used by WeChat visible send confirmation"
);
assert(executorSource.includes("selectTesseractLanguage"), "local RPA should select OCR language from the message text instead of hard-coding English");
assert(executorSource.includes("containsCjk"), "local RPA should detect Chinese/CJK message text before OCR confirmation");
assert(executorSource.includes("brew install tesseract-lang"), "local RPA should explain how to install OCR language data when Chinese confirmation is required");

assert.equal(packageJson.scripts["smoke:local-rpa"], "node scripts/smoke-local-rpa.mjs", "package script should expose local RPA smoke");
assert.equal(packageJson.scripts["doctor:local-fallback"], "node scripts/doctor-local-fallback.mjs", "package script should expose local fallback readiness doctor");
assert.equal(packageJson.scripts["e2e:local-fallback-paired"], "node scripts/e2e-local-fallback-paired.mjs", "package script should expose paired local fallback E2E");
assert(serverStore.includes("NERVA_LOCAL_RPA_COMMAND"), "server should read local RPA command configuration");
assert(serverStore.includes("runLocalAutomationCommand"), "server should execute configured local RPA command");
assert(serverStore.includes("local_automation_completed"), "server should audit completed local automation runs");
assert(serverStore.includes("idempotencyKey"), "server should use local automation idempotency keys");
assert(
  /fallback\.kind === "wechat_desktop_send"[\s\S]*?allowComposerClearedConfirmation: false/.test(executorSource),
  "WeChat desktop sends must not treat a cleared composer as proof of delivery"
);
assert(
  /fallback\.kind === "wechat_desktop_send"[\s\S]*?selectionStrategy: "visible_current"/.test(executorSource),
  "WeChat desktop fallback should only verify the currently visible conversation until a safer visual search skill is available"
);
assert(
  /fallback\.kind === "lark_desktop_send"[\s\S]*?selectionStrategy: "history_menu_then_search"/.test(executorSource),
  "Lark desktop sends should open the target from history first, then fall back to in-app search"
);
assert(
  /repeat 30 times[\s\S]*?tell application "\$\{escapedApp\}" to activate[\s\S]*?if processAllowed is true then exit repeat/.test(executorSource),
  "desktop automation should wait until the requested app, not any app, becomes frontmost"
);
assert(
  /on clickScreenPoint[\s\S]*?click at \{roundedX, roundedY\}[\s\S]*?command -v cliclick/.test(executorSource),
  "coordinate clicks should use System Events coordinates first and keep cliclick only as a fallback"
);
assert(executorSource.includes("targetVisibleTextConfirmation"), "coordinate-search target checks should return OCR-confirmed visible target evidence");
assert(executorSource.includes("target_visible_confirmation"), "coordinate-search target checks should fail when OCR cannot see the target name");
assert(
  executorSource.includes('selectionStrategy is "visible_current"') && executorSource.includes("targetVisibleTextConfirmation"),
  "WeChat target selection should use screenshot OCR to confirm the target conversation is already visible"
);
assert(
  executorSource.includes("windowBounds") && executorSource.includes("readTargetTextFromScreenshot"),
  "WeChat visible-current target checks should return window bounds and OCR cropped target regions instead of relying on full-screen OCR"
);
assert(
  !executorSource.includes("winX + 268, winY + 126"),
  "WeChat target selection should not click fixed search-result coordinates; select only after verified search focus"
);
assert(
  !executorSource.includes("Could not verify target search result"),
  "Lark search fallback must not fail before selecting the result; final conversation verification is the authoritative target check"
);
assert(
  /fallback\.kind === "lark_desktop_send"[\s\S]*?allowComposerClearedConfirmation: false/.test(executorSource),
  "Lark desktop sends must verify the sent message is visible instead of only checking that the composer cleared"
);
assert(
  /fallback\.kind === "lark_desktop_send"[\s\S]*?requireScreenshotTextConfirmation: true/.test(executorSource),
  "Lark desktop sends must require OCR screenshot confirmation before reporting completion"
);
assert(doctorSource.includes("NERVA_DOCTOR_EXPECT_WORKER_ONLINE"), "local fallback doctor should support requiring an online worker");
assert(doctorSource.includes("NERVA_DOCTOR_EXPECT_REAL_SEND_ENABLED"), "local fallback doctor should support explicit real-send readiness checks");
assert(doctorSource.includes("chi_sim"), "local fallback doctor should verify Chinese OCR language availability");
assert(pairedE2eSource.includes("NERVA_E2E_REAL_SEND"), "paired E2E should be target-check-only unless explicit real-send mode is enabled");
assert(pairedE2eSource.includes("NERVA_LOCAL_RPA_ALLOW_SEND"), "paired E2E should require the desktop executor real-send gate before sending");
assert(pairedE2eSource.includes("NERVA_E2E_LARK_CONFIRM_TARGET"), "paired E2E should require explicit Lark target confirmation before real send");
assert(pairedE2eSource.includes("NERVA_E2E_WECHAT_CONFIRM_TARGET"), "paired E2E should require explicit WeChat target confirmation before real send");

await assert.rejects(
  runNodeScript("scripts/e2e-local-fallback-paired.mjs", {
    NERVA_E2E_REAL_SEND: "1",
    NERVA_E2E_LARK_TARGET_NAME: "Hans",
    NERVA_E2E_WECHAT_TARGET_NAME: "谭汉",
    NERVA_E2E_LARK_TEXT: "blocked by smoke",
    NERVA_E2E_WECHAT_TEXT: "blocked by smoke",
    NERVA_E2E_LARK_CONFIRM_TARGET: "Hans",
    NERVA_E2E_WECHAT_CONFIRM_TARGET: "谭汉",
    NERVA_LOCAL_RPA_ALLOW_SEND: ""
  }),
  /Real paired E2E requires NERVA_LOCAL_RPA_ALLOW_SEND=1/,
  "paired real-send E2E should fail before queuing work unless the real-send gate is explicitly enabled"
);

console.log("local RPA smoke passed");

function runExecutor(stdin, env = {}, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [executorPath, ...args], {
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        ...env
      }
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("executor timed out"));
    }, 15_000);
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr || stdout || `executor exited ${code}`));
    });
    child.stdin.end(stdin);
  });
}

function runNodeScript(script, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += String(chunk); });
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(stderr || stdout || `${script} exited ${code}`));
      }
    });
  });
}
