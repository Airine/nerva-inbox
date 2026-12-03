import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, realpath, stat, symlink, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../lib/providers/storage-provider.ts", import.meta.url), "utf8");
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const module = { exports: {} };
vm.runInThisContext(`(function(require, module, exports) { ${output}\n})`)(createRequire(import.meta.url), module, module.exports);
const { LocalFsStorageProvider } = module.exports;
const directory = await mkdtemp(path.join(tmpdir(), "nerva-storage-test-"));
try {
  const root = path.join(directory, "artifacts");
  const provider = new LocalFsStorageProvider(root);
  assert.deepEqual(await provider.listObjects("not-created"), []);
  const ref = await provider.putObject({ prefix: "traces", name: "one.json", body: "private fixture" });
  assert.equal((await provider.getObject(ref)).toString(), "private fixture");
  assert.equal((await stat(ref.path)).mode & 0o777, 0o600);
  assert.equal((await stat(path.dirname(ref.path))).mode & 0o777, 0o700);
  assert.equal((await stat(root)).mode & 0o777, 0o700);
  assert.equal((await provider.listObjects("traces")).length, 1);
  const dot = await provider.putObject({ prefix: "..", name: "..", body: "contained" });
  assert.equal(path.relative(await realpath(root), dot.path), path.join("object", "object"));
  const outside = path.join(directory, "outside");
  await mkdir(outside);
  const secret = path.join(outside, "secret.txt");
  await writeFile(secret, "outside fixture");
  await assert.rejects(provider.getObject({ ...ref, path: secret }), /outside/);
  await symlink(outside, path.join(root, "escape"));
  await assert.rejects(provider.putObject({ prefix: "escape", name: "evil.txt", body: "do not write" }), /outside/);
  await assert.rejects(provider.listObjects("escape"), /outside/);
  await symlink(secret, path.join(root, "traces", "link.txt"));
  await assert.rejects(provider.getObject({ ...ref, path: path.join(root, "traces", "link.txt") }), /outside/);
  await assert.rejects(provider.putObject({ prefix: "traces", name: "link.txt", body: "do not overwrite" }));
  assert.equal((await provider.listObjects("traces")).length, 1, "symlinks must not be listed as artifacts");
  assert.equal(readFileSync(secret, "utf8"), "outside fixture");
  console.log("PASS artifact storage containment, symlink refusal, private file modes, and round-trip reads");
} finally {
  await rm(directory, { recursive: true, force: true });
}
