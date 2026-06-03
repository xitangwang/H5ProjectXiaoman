import { openSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const logPath = join(ROOT, "mirror", "server.log");
const pidPath = join(ROOT, "mirror", "server.pid");
const out = openSync(logPath, "a");

const child = spawn(process.execPath, ["server.mjs"], {
  cwd: ROOT,
  detached: true,
  env: { ...process.env, PORT: process.env.PORT || "4173" },
  stdio: ["ignore", out, out],
});

child.unref();
writeFileSync(pidPath, `${child.pid}\n`);
console.log(`started ${child.pid} http://127.0.0.1:${process.env.PORT || 4173}/`);
