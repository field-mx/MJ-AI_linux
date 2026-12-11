import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {handleEasyWrite} from "../server/routes/easywrite.mjs";

const root = resolve(process.cwd(), process.argv[2] || "dist");
const port = Number(process.env.PORT || 4173);

const mime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

function resolveFile(requestUrl) {
  const url = new URL(requestUrl, "http://localhost");
  const cleanPath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const candidate = resolve(root, cleanPath || "index.html");
  if (!candidate.startsWith(root)) return null;
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  const fallback = join(root, "index.html");
  return existsSync(fallback) ? fallback : null;
}

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  if (handleEasyWrite(req, res, url, root)) return;
  const file = resolveFile(req.url || "/");
  const schoolAsset = decodeURIComponent(url.pathname).startsWith('/assets/schools/');
  if (!file || (schoolAsset && file === join(root, "index.html"))) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const headers = { "content-type": mime[extname(file)] || "application/octet-stream" };
  if (schoolAsset) {
    headers["cache-control"] = "public, max-age=2592000";
    headers["x-content-type-options"] = "nosniff";
  }
  res.writeHead(200, headers);
  res.end(readFileSync(file));
});

server.listen(port, () => {
  const publicPath = fileURLToPath(new URL(`file://${join(root, "index.html")}`));
  console.log(`Serving ${root}`);
  console.log(`Local: http://localhost:${port}`);
  console.log(`File: ${publicPath}`);
});
