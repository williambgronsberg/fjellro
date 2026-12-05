#!/usr/bin/env node
/*
 * Local preview server: serves the repository folder the way GitHub Pages
 * does (folder/ -> folder/index.html, unknown paths -> 404.html).
 * No dependencies. Only listens on 127.0.0.1.
 *   npm run serve            -> http://localhost:8080
 *   PORT=5000 npm run serve
 */
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 8080);
const hidden = /(^|\/)(\.|node_modules|test|scripts|docs)(\/|$)|\.(md|mjs|rules|json|log)$/i;
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

async function file(path) {
  try {
    const info = await stat(path);
    if (info.isDirectory()) return file(join(path, "index.html"));
    return info.isFile() ? path : null;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  const full = normalize(join(root, pathname));
  let found = !hidden.test(pathname) && (full === root || full.startsWith(root + sep)) ? await file(full) : null;
  // GitHub Pages redirects /folder to /folder/
  if (found && !pathname.endsWith("/") && found.endsWith(`${sep}index.html`) && !full.endsWith("index.html")) {
    res.writeHead(301, { Location: `${pathname}/` }).end();
    return;
  }
  let status = 200;
  if (!found) {
    status = 404;
    found = join(root, "404.html");
  }
  res.writeHead(status, {
    "Content-Type": types[extname(found)] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  createReadStream(found).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Fjellro preview: http://localhost:${port}/`));
