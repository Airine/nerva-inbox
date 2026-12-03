import { spawn } from "node:child_process";

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: new URL("..", import.meta.url), shell: false });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    child.on("close", (code) => resolve({ code, output }));
  });
}

const result = await run("npx", ["next", "build"]);
if (result.code !== 0) {
  console.error(result.output);
  throw new Error(`next build failed with exit code ${result.code}`);
}

if (result.output.includes("Encountered unexpected file in NFT list") || result.output.includes("tracing of the whole project")) {
  console.error(result.output);
  throw new Error("next build should not trace the whole project through dynamic filesystem paths");
}

console.log("build trace smoke passed");
