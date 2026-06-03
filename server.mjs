import { createServer } from "node:http";
import { createReadStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, "mirror", "public");
const PORT = Number(process.env.PORT || 4173);

const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
};

function safeJoin(urlPath) {
  const decoded = decodeURIComponent(urlPath);
  const normalized = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  return join(PUBLIC, normalized);
}

async function resolvePath(pathname) {
  let target = safeJoin(pathname);
  if (existsSync(target)) {
    const info = await stat(target);
    if (info.isDirectory()) target = join(target, "index.html");
    if (existsSync(target)) return target;
  }

  const routeIndex = safeJoin(join(pathname, "index.html"));
  if (existsSync(routeIndex)) return routeIndex;

  return join(PUBLIC, "index.html");
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const target = await resolvePath(url.pathname);
    const type = mime[extname(target).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    createReadStream(target).pipe(res);
  } catch (error) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(error.stack || String(error));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Xiaoman personal site running at http://127.0.0.1:${PORT}/`);
});
