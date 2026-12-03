#!/usr/bin/env node
import { execFile } from "node:child_process";
import { stat, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

try {
  if (process.argv.includes("--preflight")) {
    writeResult(await preflight());
    process.exit(0);
  }

  const prepareOnly = process.argv.includes("--prepare-only");
  const input = await readStdin();
  const fallback = parseFallback(input);
  const allowSend = process.env.NERVA_LOCAL_RPA_ALLOW_SEND === "1";

  if (!allowSend && !prepareOnly) {
    throw localRpaError("disabled", "Local RPA real send is disabled. Set NERVA_LOCAL_RPA_ALLOW_SEND=1 only after explicitly enabling real desktop sends.");
  }

  if (fallback.kind === "lark_desktop_send") {
    const targetName = requireHumanTargetName(fallback, ["this external contact", "this Feishu/Lark chat", "Feishu/Lark contact"]);
    const result = await sendWithDesktopApp({
      appCandidates: ["Lark", "Feishu", "飞书"],
      expectedProcessNames: ["Lark", "Feishu", "飞书"],
      targetName,
      text: fallback.payload.text,
      selectionStrategy: "history_menu_then_search",
      allowComposerClearedConfirmation: false,
      requireScreenshotTextConfirmation: true,
      prepareOnly
    });
    writeResult({
      status: prepareOnly ? "prepared" : "completed",
      ...(prepareOnly ? {} : { providerResultId: `local_rpa_lark_${Date.now()}` }),
      target: fallback.target,
      targetName,
      stage: result.stage,
      appName: result.appName,
      screenshotPath: result.screenshotPath,
      targetVisibleTextConfirmation: result.targetVisibleTextConfirmation,
      usedCoordinateSearch: result.usedCoordinateSearch
    });
    process.exit(0);
  }

  if (fallback.kind === "wechat_desktop_send") {
    const targetName = requireHumanTargetName(fallback, ["this WeChat conversation", "WeChat contact"]);
    const result = await sendWithDesktopApp({
      appCandidates: ["WeChat", "微信"],
      expectedProcessNames: ["WeChat", "微信"],
      targetName,
      text: fallback.payload.text,
      selectionStrategy: "visible_current",
      allowComposerClearedConfirmation: false,
      requireScreenshotTextConfirmation: true,
      prepareOnly
    });
    writeResult({
      status: prepareOnly ? "prepared" : "completed",
      ...(prepareOnly ? {} : { providerResultId: `local_rpa_wechat_${Date.now()}` }),
      target: fallback.target,
      targetName,
      stage: result.stage,
      appName: result.appName,
      screenshotPath: result.screenshotPath,
      targetVisibleTextConfirmation: result.targetVisibleTextConfirmation,
      usedCoordinateSearch: result.usedCoordinateSearch
    });
    process.exit(0);
  }

  throw localRpaError("input", `Unsupported local automation kind: ${fallback.kind}`);
} catch (error) {
  const failure = normalizeFailure(error);
  writeResult(failure);
  process.exit(1);
}

async function preflight() {
  const allowSend = process.env.NERVA_LOCAL_RPA_ALLOW_SEND === "1";
  const [accessibility, larkApp, wechatApp, tesseract] = await Promise.all([
    checkAccessibility(),
    firstLaunchableApp(["Lark", "Feishu", "飞书"]),
    firstLaunchableApp(["WeChat", "微信"]),
    checkTesseract()
  ]);
  const checks = [
    {
      id: "allow_send",
      status: allowSend ? "ready" : "blocked",
      label: "Real desktop sends",
      remediation: allowSend ? undefined : "Set NERVA_LOCAL_RPA_ALLOW_SEND=1 only after explicitly enabling real desktop sends."
    },
    {
      id: "accessibility",
      status: accessibility.enabled ? "ready" : "blocked",
      label: "macOS Accessibility",
      remediation: accessibility.enabled ? undefined : "Grant Accessibility permission to the terminal or local bridge host in macOS Privacy & Security."
    },
    {
      id: "lark_app",
      status: larkApp ? "ready" : "blocked",
      label: "Feishu/Lark desktop app",
      remediation: larkApp ? undefined : "Install and sign in to the Feishu/Lark desktop app."
    },
    {
      id: "wechat_app",
      status: wechatApp ? "ready" : "blocked",
      label: "WeChat desktop app",
      remediation: wechatApp ? undefined : "Install and sign in to the WeChat desktop app."
    },
    {
      id: "wechat_ocr",
      status: tesseract.available ? "ready" : "blocked",
      label: "WeChat visible send OCR",
      remediation: tesseract.available ? undefined : "Install Tesseract OCR so WeChat desktop sends can be visibly confirmed after sending."
    }
  ];
  return {
    status: checks.every((check) => check.status === "ready") ? "ready" : "blocked",
    allowSend,
    accessibility,
    providers: {
      lark: { appAvailable: Boolean(larkApp), appName: larkApp || undefined },
      wechat: {
        appAvailable: Boolean(wechatApp),
        appName: wechatApp || undefined,
        ocrAvailable: tesseract.available,
        ocrCommand: tesseract.command,
        ocrLanguages: tesseract.languages,
        cjkOcrAvailable: tesseract.cjkAvailable,
        ocrError: tesseract.error
      }
    },
    checks
  };
}

async function checkAccessibility() {
  try {
    const { stdout } = await execFileAsync("osascript", ["-e", 'tell application "System Events" to UI elements enabled'], { timeout: 5_000 });
    return { enabled: stdout.trim() === "true" };
  } catch (error) {
    return {
      enabled: false,
      error: error instanceof Error ? error.message : "Could not check macOS Accessibility permission"
    };
  }
}

async function sendWithDesktopApp({ appCandidates, expectedProcessNames, targetName, text, selectionStrategy, allowComposerClearedConfirmation, requireScreenshotTextConfirmation, prepareOnly }) {
  const appName = await firstLaunchableApp(appCandidates);
  if (!appName) throw localRpaError("app", `Could not find a desktop app from candidates: ${appCandidates.join(", ")}`);
  await execFileAsync("open", ["-a", appName], { timeout: 5_000 }).catch(() => undefined);
  const script = buildAppleScript({ appName, expectedProcessNames: expectedProcessNames || appCandidates, targetName, text, selectionStrategy, allowComposerClearedConfirmation, requireScreenshotTextConfirmation, prepareOnly });
  if (process.env.NERVA_LOCAL_RPA_DEBUG_SCRIPT) {
    await writeFile(process.env.NERVA_LOCAL_RPA_DEBUG_SCRIPT, script, "utf8");
  }
  let stdout = "";
  let stderr = "";
  try {
    const result = await execFileAsync("osascript", ["-e", script], { timeout: 45_000, maxBuffer: 1024 * 1024 });
    stdout = result.stdout;
    stderr = result.stderr;
  } catch (error) {
    stdout = typeof error === "object" && error && "stdout" in error ? String(error.stdout || "") : "";
    stderr = typeof error === "object" && error && "stderr" in error ? String(error.stderr || "") : "";
    const structured = parseAppleScriptFailure(`${stdout}\n${stderr}`);
    if (structured) throw localRpaError(structured.stage || "osascript", structured.error || "Desktop automation failed", structured);
    throw localRpaError("osascript", error instanceof Error ? error.message : "Desktop automation failed");
  }
  const result = parseAppleScriptResult(stdout);
  if (result.status === "needs_visible_confirmation" && requireScreenshotTextConfirmation) {
    const screenshotPath = await captureVisibleConfirmation(appName);
    const visibleText = await readVisibleTextFromScreenshot(screenshotPath, text);
    if (!visibleTextContainsMessage(visibleText, text)) {
      throw localRpaError("visible_confirmation", "Desktop automation sent keystrokes, but the sent message was not visible in the app screenshot.", {
        stage: result.stage || "needs_visible_confirmation",
        screenshotPath,
        visibleTextPreview: visibleText.slice(0, 300)
      });
    }
    return {
      ...result,
      status: "completed",
      stage: "sent_visible_ocr",
      appName,
      screenshotPath,
      visibleTextConfirmation: "ocr"
    };
  }
  const expectedStatus = prepareOnly ? "prepared" : "completed";
  if (result.status !== expectedStatus) {
    throw localRpaError(result.stage || "unknown", result.error || `Desktop automation did not reach ${expectedStatus}: ${result.status || "unknown"}`, result);
  }
  const screenshotPath = result.status === "completed" || result.status === "prepared"
    ? await captureVisibleConfirmation(appName).catch(() => undefined)
    : undefined;
  if (prepareOnly && (result.usedCoordinateSearch === "true" || selectionStrategy === "visible_current") && screenshotPath) {
    const visibleText = await readTargetTextFromScreenshot(screenshotPath, targetName, result.windowBounds);
    if (!visibleTextContainsMessage(visibleText, targetName)) {
      throw localRpaError("target_visible_confirmation", "Desktop automation prepared a conversation, but the target name was not visible in the app screenshot.", {
        stage: result.stage || "target_prepared",
        screenshotPath,
        targetName,
        windowBounds: result.windowBounds,
        visibleTextPreview: visibleText.slice(0, 300)
      });
    }
    return { ...result, appName, screenshotPath, targetVisibleTextConfirmation: "ocr" };
  }
  return { ...result, appName, screenshotPath };
}

async function firstLaunchableApp(appCandidates) {
  for (const app of appCandidates) {
    const result = await execFileAsync("osascript", ["-e", `id of application "${escapeAppleScriptString(app)}"`], { timeout: 5_000 })
      .then(() => app)
      .catch(() => null);
    if (result) return result;
  }
  return null;
}

async function checkTesseract() {
  const command = "tesseract --version";
  try {
    await execFileAsync("tesseract", ["--version"], { timeout: 5_000 });
    const languages = await listTesseractLanguages();
    return { available: true, command, languages, cjkAvailable: hasCjkOcrLanguage(languages) };
  } catch (error) {
    return {
      available: false,
      command,
      languages: [],
      cjkAvailable: false,
      error: error instanceof Error ? error.message : "Tesseract is not available"
    };
  }
}

async function listTesseractLanguages() {
  try {
    const { stdout, stderr } = await execFileAsync("tesseract", ["--list-langs"], { timeout: 5_000, maxBuffer: 1024 * 1024 });
    return `${stdout}\n${stderr}`
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("List of available languages"));
  } catch {
    return [];
  }
}

async function captureVisibleConfirmation(appName) {
  const safeApp = String(appName).replace(/[^a-z0-9_-]+/gi, "_").toLowerCase();
  const path = `/tmp/nerva-local-rpa-${safeApp}-${Date.now()}.png`;
  await execFileAsync("screencapture", ["-x", path], { timeout: 5_000 });
  return path;
}

async function readVisibleTextFromScreenshot(screenshotPath, expectedText) {
  await waitForReadableFile(screenshotPath);
  const imageName = basename(screenshotPath);
  const imageDir = dirname(screenshotPath);
  const language = await selectTesseractLanguage(expectedText);
  try {
    const { stdout } = await execFileAsync("tesseract", [imageName, "stdout", "-l", language], {
      cwd: imageDir,
      timeout: 12_000,
      maxBuffer: 1024 * 1024
    });
    return normalizeForAppleScriptSearch(stdout);
  } catch (error) {
    throw localRpaError("visible_confirmation", "Tesseract OCR is required to confirm desktop sends visibly appeared after sending.", {
      screenshotPath,
      ocrLanguage: language,
      ocrError: error instanceof Error ? error.message : "OCR failed"
    });
  }
}

async function readTargetTextFromScreenshot(screenshotPath, expectedText, windowBounds) {
  const regions = await cropTargetRegions(screenshotPath, windowBounds);
  if (regions.length === 0) return readVisibleTextFromScreenshot(screenshotPath, expectedText);
  const chunks = [];
  const errors = [];
  for (const region of regions) {
    try {
      const text = await readVisibleTextFromScreenshot(region.path, expectedText);
      chunks.push(`${region.name}: ${text}`);
      if (visibleTextContainsMessage(text, expectedText)) break;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (chunks.length > 0) return chunks.join("\n");
  throw localRpaError("target_visible_confirmation", "Could not OCR any cropped target confirmation region.", {
    screenshotPath,
    windowBounds,
    ocrErrors: errors
  });
}

async function cropTargetRegions(screenshotPath, windowBounds) {
  const bounds = normalizeWindowBounds(windowBounds);
  if (!bounds) return [];
  const { default: sharp } = await import("sharp");
  const image = sharp(screenshotPath);
  const metadata = await image.metadata();
  const imageWidth = metadata.width || 0;
  const imageHeight = metadata.height || 0;
  if (imageWidth <= 0 || imageHeight <= 0) return [];
  const scales = uniqueNumbers([
    1,
    2,
    imageWidth / Math.max(1, bounds.x + bounds.width),
    imageHeight / Math.max(1, bounds.y + bounds.height)
  ]).filter((scale) => scale > 0.5 && scale < 4);
  const pointRegions = [
    { name: "conversation-title", x: bounds.x + bounds.width * 0.28, y: bounds.y + 18, width: bounds.width * 0.45, height: 74 },
    { name: "left-selected-chat", x: bounds.x + 70, y: bounds.y + 62, width: Math.min(bounds.width * 0.34, 420), height: 126 },
    { name: "conversation-header-wide", x: bounds.x + bounds.width * 0.22, y: bounds.y + 0, width: bounds.width * 0.56, height: 118 }
  ];
  const cropped = [];
  let index = 0;
  for (const scale of scales) {
    for (const region of pointRegions) {
      const extract = clampRegion({
        left: Math.round(region.x * scale),
        top: Math.round(region.y * scale),
        width: Math.round(region.width * scale),
        height: Math.round(region.height * scale)
      }, imageWidth, imageHeight);
      if (!extract) continue;
      const path = screenshotPath.replace(/\.png$/i, `-${region.name}-${index}.png`);
      await sharp(screenshotPath).extract(extract).png().toFile(path);
      cropped.push({ name: `${region.name}@${scale.toFixed(2)}x`, path });
      index += 1;
    }
  }
  return cropped;
}

function normalizeWindowBounds(windowBounds) {
  if (!windowBounds || typeof windowBounds !== "object") return null;
  const x = Number(windowBounds.x);
  const y = Number(windowBounds.y);
  const width = Number(windowBounds.width);
  const height = Number(windowBounds.height);
  if (![x, y, width, height].every(Number.isFinite) || width <= 100 || height <= 100) return null;
  return { x, y, width, height };
}

function clampRegion(region, imageWidth, imageHeight) {
  const left = Math.max(0, Math.min(imageWidth - 1, region.left));
  const top = Math.max(0, Math.min(imageHeight - 1, region.top));
  const right = Math.max(left + 1, Math.min(imageWidth, region.left + Math.max(1, region.width)));
  const bottom = Math.max(top + 1, Math.min(imageHeight, region.top + Math.max(1, region.height)));
  const width = right - left;
  const height = bottom - top;
  if (width < 20 || height < 20) return null;
  return { left, top, width, height };
}

function uniqueNumbers(values) {
  const rounded = [];
  for (const value of values) {
    const number = Number(value);
    if (!Number.isFinite(number)) continue;
    const normalized = Math.round(number * 100) / 100;
    if (!rounded.includes(normalized)) rounded.push(normalized);
  }
  return rounded;
}

async function selectTesseractLanguage(expectedText) {
  const languages = await listTesseractLanguages();
  if (containsCjk(expectedText)) {
    const cjkLanguage = preferredCjkOcrLanguage(languages);
    if (!cjkLanguage) {
      throw localRpaError("visible_confirmation", "Chinese OCR language data is required to visibly confirm this desktop send.", {
        requiredOcrLanguage: "chi_sim",
        availableOcrLanguages: languages,
        remediation: "Install Tesseract Chinese language data, for example: brew install tesseract-lang."
      });
    }
    return languages.includes("eng") ? `${cjkLanguage}+eng` : cjkLanguage;
  }
  return languages.includes("eng") ? "eng" : languages[0] || "eng";
}

function hasCjkOcrLanguage(languages) {
  return Boolean(preferredCjkOcrLanguage(languages));
}

function preferredCjkOcrLanguage(languages) {
  return ["chi_sim", "chi_tra", "jpn", "kor"].find((language) => languages.includes(language));
}

function containsCjk(value) {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(String(value));
}

async function waitForReadableFile(path) {
  const startedAt = Date.now();
  let lastSize = -1;
  while (Date.now() - startedAt < 3_000) {
    try {
      const file = await stat(path);
      if (file.size > 0 && file.size === lastSize) return;
      lastSize = file.size;
    } catch {
      // Continue polling until screencapture has closed the file.
    }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  await stat(path);
}

function visibleTextContainsMessage(visibleText, messageText) {
  const visible = compactVisibleText(visibleText);
  const message = compactVisibleText(messageText);
  if (!message) return false;
  if (visible.includes(message)) return true;
  const words = String(messageText).match(/[a-z0-9]{4,}/gi) || [];
  return words.length > 0 && words.every((word) => visible.includes(compactVisibleText(word)));
}

function compactVisibleText(value) {
  return String(value)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function buildAppleScript({ appName, expectedProcessNames, targetName, text, selectionStrategy, allowComposerClearedConfirmation, requireScreenshotTextConfirmation, prepareOnly }) {
  const escapedApp = escapeAppleScriptString(appName);
  const escapedTarget = escapeAppleScriptString(targetName);
  const escapedText = escapeAppleScriptString(text);
  const escapedTargetNeedle = escapeAppleScriptString(normalizeForAppleScriptSearch(targetName));
  const escapedMessageNeedle = escapeAppleScriptString(normalizeForAppleScriptSearch(messageNeedle(text)));
  const escapedSelectionStrategy = escapeAppleScriptString(selectionStrategy || "search");
  const expectedProcessList = (expectedProcessNames || [appName])
    .map((name) => `"${escapeAppleScriptString(name)}"`)
    .join(", ");
  const allowComposerCleared = allowComposerClearedConfirmation ? "true" : "false";
  const requireScreenshotText = requireScreenshotTextConfirmation ? "true" : "false";
  const prepareOnlyFlag = prepareOnly ? "true" : "false";
  return `
on jsonEscape(valueText)
  set AppleScript's text item delimiters to "\\\\"
  set parts to text items of valueText
  set AppleScript's text item delimiters to "\\\\\\\\"
  set valueText to parts as text
  set AppleScript's text item delimiters to "\\""
  set parts to text items of valueText
  set AppleScript's text item delimiters to "\\\\\\""
  set valueText to parts as text
  set AppleScript's text item delimiters to linefeed
  set parts to text items of valueText
  set AppleScript's text item delimiters to "\\\\n"
  set valueText to parts as text
  set AppleScript's text item delimiters to ""
  return valueText
end jsonEscape

on finishOk(stageName, processName)
  return "{\\"status\\":\\"completed\\",\\"stage\\":\\"" & jsonEscape(stageName) & "\\",\\"processName\\":\\"" & jsonEscape(processName) & "\\"}"
end finishOk

on finishPrepared(stageName, processName, usedCoordinateSearchText, winX, winY, winW, winH)
  return "{\\"status\\":\\"prepared\\",\\"stage\\":\\"" & jsonEscape(stageName) & "\\",\\"processName\\":\\"" & jsonEscape(processName) & "\\",\\"usedCoordinateSearch\\":\\"" & jsonEscape(usedCoordinateSearchText) & "\\",\\"windowBounds\\":{\\"x\\":" & winX & ",\\"y\\":" & winY & ",\\"width\\":" & winW & ",\\"height\\":" & winH & "}}"
end finishPrepared

on finishNeedsVisibleConfirmation(stageName, processName)
  return "{\\"status\\":\\"needs_visible_confirmation\\",\\"stage\\":\\"" & jsonEscape(stageName) & "\\",\\"processName\\":\\"" & jsonEscape(processName) & "\\"}"
end finishNeedsVisibleConfirmation

on finishError(stageName, messageText)
  error "{\\"status\\":\\"failed\\",\\"stage\\":\\"" & jsonEscape(stageName) & "\\",\\"error\\":\\"" & jsonEscape(messageText) & "\\"}"
end finishError

on normalizeText(valueText)
  set valueText to valueText as text
  set AppleScript's text item delimiters to {return, linefeed, tab}
  set parts to text items of valueText
  set AppleScript's text item delimiters to " "
  set valueText to parts as text
  set AppleScript's text item delimiters to ""
  return valueText
end normalizeText

on elementText(theElement, depthLeft)
  if depthLeft is less than 0 then return ""
  set outputText to ""
  try
    set elementName to name of theElement
    if elementName is not missing value then set outputText to outputText & " " & elementName
  end try
  try
    set elementValue to value of theElement
    if elementValue is not missing value then set outputText to outputText & " " & (elementValue as text)
  end try
  try
    set elementDescription to description of theElement
    if elementDescription is not missing value then set outputText to outputText & " " & elementDescription
  end try
  try
    tell application "System Events" to set childElements to UI elements of theElement
    repeat with childElement in childElements
      set nextDepth to depthLeft - 1
      set childText to my elementText(childElement, nextDepth)
      set outputText to outputText & " " & childText
    end repeat
  end try
  return outputText
end elementText

on frontWindowText(processName)
  tell application "System Events"
    tell process processName
      if not (exists window 1) then my finishError("window", "No front window is available for " & processName)
      return my normalizeText(my elementText(window 1, 7))
    end tell
  end tell
end frontWindowText

on focusedText(processName)
  tell application "System Events"
    tell process processName
      try
        set focusedElement to value of attribute "AXFocusedUIElement"
        try
          return my normalizeText(value of focusedElement as text)
        on error
          return ""
        end try
      on error
        return ""
      end try
    end tell
  end tell
end focusedText

on focusedElementY(processName)
  tell application "System Events"
    tell process processName
      try
        set focusedElement to value of attribute "AXFocusedUIElement"
        set focusedPosition to position of focusedElement
        return item 2 of focusedPosition
      on error
        return -1
      end try
    end tell
  end tell
end focusedElementY

on clickScreenPoint(xPos, yPos)
  set roundedX to round xPos rounding as taught in school
  set roundedY to round yPos rounding as taught in school
  try
    tell application "System Events"
      click at {roundedX, roundedY}
    end tell
    return
  on error systemEventsClickError
    set clickTool to do shell script "command -v cliclick || true"
    if clickTool is "" then set clickTool to "/opt/homebrew/bin/cliclick"
    try
      do shell script quoted form of clickTool & " c:" & roundedX & "," & roundedY
    on error errText
      my finishError("mouse", "Desktop coordinate click failed. System Events: " & systemEventsClickError & "; cliclick: " & errText)
    end try
  end try
end clickScreenPoint

on largestWindowBounds(processName)
  tell application "System Events"
    tell process processName
      if not (exists window 1) then my finishError("window", "No front window is available for " & processName)
      set bestArea to 0
      set bestWindow to missing value
      repeat with candidateWindow in windows
        set candidateSize to size of candidateWindow
        set areaValue to (item 1 of candidateSize) * (item 2 of candidateSize)
        if areaValue > bestArea then
          set bestArea to areaValue
          set bestWindow to candidateWindow
        end if
      end repeat
      set winPosition to position of bestWindow
      set winSize to size of bestWindow
      return {item 1 of winPosition, item 2 of winPosition, item 1 of winSize, item 2 of winSize}
    end tell
  end tell
end largestWindowBounds

set previousClipboard to the clipboard
set targetNeedle to "${escapedTargetNeedle}"
set messageNeedle to "${escapedMessageNeedle}"
set targetText to "${escapedTarget}"
set sentText to "${escapedText}"
set activeProcessName to ""
set openedFromHistoryMenu to false
set usedSearchFallback to false
set usedCoordinateSearch to false
set selectionStrategy to "${escapedSelectionStrategy}"
set allowComposerClearedConfirmation to ${allowComposerCleared}
set requireScreenshotTextConfirmation to ${requireScreenshotText}
set prepareOnly to ${prepareOnlyFlag}
set expectedProcessNames to {${expectedProcessList}}
set winX to 0
set winY to 0
set winW to 0
set winH to 0

try
  tell application "${escapedApp}" to activate
  delay 0.9
  tell application "System Events"
    if not (UI elements enabled) then my finishError("accessibility", "macOS Accessibility permission is required for local desktop send verification.")
    set processAllowed to false
    repeat 30 times
      try
        tell application "${escapedApp}" to activate
        set activeProcessName to name of first application process whose frontmost is true
        set processAllowed to false
        repeat with expectedProcessName in expectedProcessNames
          if activeProcessName is (expectedProcessName as text) then set processAllowed to true
        end repeat
        if processAllowed is true then exit repeat
      end try
      delay 0.2
    end repeat
    if activeProcessName is "" then my finishError("process", "Could not determine the active desktop app process after launching ${escapedApp}.")
    if processAllowed is false then my finishError("process", "Expected ${escapedApp} to be frontmost, but frontmost process is " & activeProcessName & ".")
    tell process activeProcessName to set frontmost to true
    delay 0.2
    key code 53
    delay 0.2
    if selectionStrategy is "history_menu_only" or selectionStrategy is "history_menu_then_search" then
      try
        tell process activeProcessName
          if exists menu bar item "历史记录" of menu bar 1 then
            if exists menu item targetText of menu 1 of menu bar item "历史记录" of menu bar 1 then
              click menu item targetText of menu 1 of menu bar item "历史记录" of menu bar 1
              set openedFromHistoryMenu to true
            end if
          end if
        end tell
      end try
    end if
    if selectionStrategy is "history_menu_only" and openedFromHistoryMenu is false then
      my finishError("target", "Target was not found in the desktop app History menu: ${escapedTarget}")
    end if
    if selectionStrategy is "coordinate_search" then
      set windowBounds to my largestWindowBounds(activeProcessName)
      set winX to item 1 of windowBounds
      set winY to item 2 of windowBounds
      set winW to item 3 of windowBounds
      set winH to item 4 of windowBounds
      my clickScreenPoint(winX + 150, winY + 53)
      delay 0.25
      keystroke "a" using command down
      delay 0.1
      set the clipboard to targetText
      delay 0.1
      keystroke "v" using command down
      delay 0.8
      set searchFocusY to my focusedElementY(activeProcessName)
      set searchText to my focusedText(activeProcessName)
      if searchFocusY is -1 or searchFocusY > (winY + 170) then
        keystroke "a" using command down
        delay 0.1
        key code 51
        my finishError("target_search_focus", "WeChat search did not keep focus in the top search field; refusing to select a result.")
      end if
      if searchText does not contain targetNeedle then my finishError("target_search_focus", "WeChat search field does not contain the target name after paste.")
      key code 36
      delay 1.2
      set usedCoordinateSearch to true
    end if
    if selectionStrategy is "visible_current" then
      set windowBounds to my largestWindowBounds(activeProcessName)
      set winX to item 1 of windowBounds
      set winY to item 2 of windowBounds
      set winW to item 3 of windowBounds
      set winH to item 4 of windowBounds
      set usedCoordinateSearch to true
    end if
    if selectionStrategy is not "history_menu_only" and selectionStrategy is not "coordinate_search" and selectionStrategy is not "visible_current" and openedFromHistoryMenu is false then
      tell process activeProcessName
        set frontmost to true
      end tell
      delay 0.2
      key code 53
      delay 0.2
      keystroke "k" using command down
      delay 0.35
      set usedSearchFallback to true
    end if
  end tell
  if usedSearchFallback is true then
    set the clipboard to targetText
    delay 0.1
    tell application "System Events"
      keystroke "v" using command down
    end tell
    delay 0.8
    tell application "System Events"
      key code 36
    end tell
  end if
  delay 1.0
  tell application "System Events"
    tell process activeProcessName to set frontmost to true
    delay 0.2
    key code 53
    delay 0.2
  end tell
  if openedFromHistoryMenu is false then
    if usedCoordinateSearch is false and selectionStrategy is not "visible_current" then
      set conversationText to frontWindowText(activeProcessName)
      if conversationText does not contain targetNeedle then my finishError("target", "Could not verify target conversation: ${escapedTarget}")
    end if
  end if
  if prepareOnly is true then
    set the clipboard to previousClipboard
    return finishPrepared("target_prepared", activeProcessName, usedCoordinateSearch as text, winX as text, winY as text, winW as text, winH as text)
  end if
  if usedCoordinateSearch is true then
    my clickScreenPoint(winX + (winW / 2), winY + winH - 55)
    delay 0.2
  end if
  if usedCoordinateSearch is true then
    tell application "System Events"
      keystroke "a" using command down
      delay 0.1
      key code 51
      delay 0.1
    end tell
  end if
  set the clipboard to sentText
  delay 0.1
  tell application "System Events"
    keystroke "v" using command down
  end tell
  delay 0.5
  set composerText to focusedText(activeProcessName)
  if composerText does not contain messageNeedle and allowComposerClearedConfirmation is false and requireScreenshotTextConfirmation is false then my finishError("composer", "Could not verify the approved draft was pasted into the composer.")
  tell application "System Events"
    key code 36
  end tell
  delay 1.2
  set afterSendText to frontWindowText(activeProcessName)
  set afterFocusedText to focusedText(activeProcessName)
  if afterFocusedText contains messageNeedle then my finishError("send", "Composer still contains the approved draft after pressing send.")
  if afterSendText does not contain messageNeedle and requireScreenshotTextConfirmation is true then
    set the clipboard to previousClipboard
    return finishNeedsVisibleConfirmation("sent_requires_screenshot_confirmation", activeProcessName)
  end if
  if afterSendText does not contain messageNeedle and allowComposerClearedConfirmation is false then my finishError("send", "Could not verify the sent message is visible in the conversation.")
  if afterSendText does not contain messageNeedle and allowComposerClearedConfirmation is true then
    set the clipboard to previousClipboard
    return finishOk("sent_composer_cleared", activeProcessName)
  end if
  set the clipboard to previousClipboard
  return finishOk("sent_visible", activeProcessName)
on error errText number errNum
  try
    set the clipboard to previousClipboard
  end try
  if errText starts with "{\\"status\\":\\"failed\\"" then error errText
  error "{\\"status\\":\\"failed\\",\\"stage\\":\\"osascript\\",\\"error\\":\\"" & jsonEscape(errText) & "\\"}"
end try
`;
}

function parseFallback(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Expected local automation fallback JSON on stdin");
  }
  if (!parsed || typeof parsed !== "object") throw new Error("Fallback must be an object");
  if (!["lark_desktop_send", "wechat_desktop_send"].includes(parsed.kind)) {
    throw new Error("Fallback kind must be lark_desktop_send or wechat_desktop_send");
  }
  if (!parsed.payload || typeof parsed.payload.text !== "string" || !parsed.payload.text.trim()) {
    throw new Error("Fallback payload.text is required");
  }
  if (!parsed.target || typeof parsed.target !== "object") {
    parsed.target = {};
  }
  return parsed;
}

function requireHumanTargetName(fallback, blockedNames) {
  const displayName = String(fallback.target?.displayName || "").trim();
  if (!displayName || blockedNames.includes(displayName)) {
    throw localRpaError("target", "Local RPA requires a human-readable target displayName before it can send.");
  }
  if (/^(oc_|ou_|om_|chat_|wxid_|gh_)/i.test(displayName) || /^[a-f0-9_-]{16,}$/i.test(displayName)) {
    throw localRpaError("target", "Local RPA target displayName looks like an id; refusing to send without a human-readable name.");
  }
  return displayName;
}

function messageNeedle(text) {
  return normalizeForAppleScriptSearch(text).slice(0, 80);
}

function normalizeForAppleScriptSearch(value) {
  return String(value).replace(/\s+/g, " ").trim();
}

function parseAppleScriptResult(stdout) {
  const text = String(stdout || "").trim();
  if (!text) throw localRpaError("osascript", "Desktop automation returned no result");
  try {
    return JSON.parse(text);
  } catch {
    throw localRpaError("osascript", `Desktop automation returned invalid JSON: ${text.slice(0, 200)}`);
  }
}

function parseAppleScriptFailure(output) {
  const match = String(output || "").match(/\{"status":"failed"[\s\S]*?\}/);
  if (!match) return null;
  try {
    return JSON.parse(match[0]);
  } catch {
    return null;
  }
}

function localRpaError(stage, message, detail = {}) {
  const error = new Error(message);
  error.stage = stage;
  error.detail = detail;
  return error;
}

function normalizeFailure(error) {
  const stage = typeof error === "object" && error && "stage" in error ? String(error.stage || "unknown") : "unknown";
  const detail = typeof error === "object" && error && "detail" in error && error.detail && typeof error.detail === "object" ? error.detail : {};
  return {
    status: "failed",
    stage,
    error: error instanceof Error ? error.message : "Local RPA executor failed",
    ...detail
  };
}

function escapeAppleScriptString(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function writeResult(result) {
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}
