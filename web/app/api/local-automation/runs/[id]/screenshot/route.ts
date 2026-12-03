import { readFile } from "node:fs/promises";
import path from "node:path";
import { ensurePostgresHydrated, getLocalAutomationRun, notFound } from "../../../../../../lib/server-store";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensurePostgresHydrated();
  const { id } = await context.params;
  const run = getLocalAutomationRun(id);
  if (!run) return notFound("Local automation run not found");
  const screenshotPath = screenshotPathFromWorkerOutput(run.workerOutput);
  if (!screenshotPath) return notFound("Local automation screenshot not found");
  const normalized = path.normalize(screenshotPath);
  const allowedPrefix = path.join("/tmp", "nerva-local-rpa-");
  if (!normalized.startsWith(allowedPrefix) || path.extname(normalized).toLowerCase() !== ".png") {
    return notFound("Local automation screenshot is outside the allowed evidence path");
  }
  const image = await readFile(normalized).catch(() => undefined);
  if (!image) return notFound("Local automation screenshot file not found");
  return new Response(new Uint8Array(image), {
    headers: {
      "content-type": "image/png",
      "cache-control": "no-store"
    }
  });
}

function screenshotPathFromWorkerOutput(workerOutput: unknown) {
  if (!workerOutput || typeof workerOutput !== "object") return "";
  const screenshotPath = (workerOutput as { screenshotPath?: unknown }).screenshotPath;
  return typeof screenshotPath === "string" ? screenshotPath : "";
}
