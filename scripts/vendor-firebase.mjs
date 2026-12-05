#!/usr/bin/env node
/*
 * Copy the Firebase browser builds we use from node_modules into
 * vendor/firebase/, so the site serves them itself (no CDN, no build tool).
 * Their import of firebase-app from www.gstatic.com is rewritten to the
 * local copy. Run after updating the `firebase` package:
 *   npm run vendor
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "firebase");
const out = join(root, "vendor", "firebase");
const files = ["firebase-app.js", "firebase-auth.js", "firebase-firestore-lite.js"];

const { version } = JSON.parse(readFileSync(join(src, "package.json"), "utf8"));
mkdirSync(out, { recursive: true });

for (const file of files) {
  let code = readFileSync(join(src, file), "utf8");
  code = code.replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-app\.js/g, "./firebase-app.js");
  code = code.replace(/\n?\/\/# sourceMappingURL=.*$/gm, "");
  if (/https:\/\/www\.gstatic\.com\/firebasejs/.test(code)) throw new Error(`${file} still imports from the CDN`);
  writeFileSync(join(out, file), `/* firebase ${version} (vendored by scripts/vendor-firebase.mjs) */\n${code}\n`);
  console.log(`vendor/firebase/${file}`);
}
writeFileSync(join(out, "VERSION"), `${version}\n`);
