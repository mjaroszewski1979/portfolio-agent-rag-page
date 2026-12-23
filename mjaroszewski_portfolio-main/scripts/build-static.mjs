#!/usr/bin/env node
/* ==========================================================================
   Build the static site into ./dist for Netlify.
   --------------------------------------------------------------------------
   Only the files actually used by index.html are copied, so the deploy does
   not expose server code (netlify/functions), SQL migrations, tests or legacy
   unused assets. The repository root still opens directly via file://.
   ========================================================================== */

import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(rootDir, "dist");

const REQUIRED_FILES = [
  "index.html",
  "favicon.png",
  "css/bootstrap.min.css",
  "css/aos.css",
  "css/style.css",
  "css/portfolio.css",
  "js/jquery-3.3.1.min.js",
  "js/jquery-migrate-3.0.1.min.js",
  "js/bootstrap.min.js",
  "js/jquery.easing.1.3.js",
  "js/aos.js",
  "js/typed.js",
  "js/jquery.sticky.js",
  "js/particles.js",
  "js/chat.js",
  "js/main.js",
  "images/maciej_portrait_image.jpg",
  "images/person_1.jpg",
  "fonts/icomoon/style.css"
];

const REQUIRED_DIRS = ["fonts/icomoon/fonts"];

const OPTIONAL_FILES = [
  // Resume buttons link to this file; deploy still succeeds without it (with a warning).
  "Maciej_Jaroszewski.pdf"
];

function fail(message) {
  console.error("[build] ERROR: " + message);
  process.exit(1);
}

function directorySize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name);
    total += entry.isDirectory() ? directorySize(entryPath) : statSync(entryPath).size;
  }
  return total;
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

let entryCount = 0;

for (const relativePath of REQUIRED_FILES) {
  const source = path.join(rootDir, relativePath);
  if (!existsSync(source)) {
    fail("Missing required asset: " + relativePath);
  }
  const target = path.join(outDir, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(source, target);
  entryCount += 1;
}

for (const relativeDir of REQUIRED_DIRS) {
  const source = path.join(rootDir, relativeDir);
  if (!existsSync(source)) {
    fail("Missing required directory: " + relativeDir);
  }
  cpSync(source, path.join(outDir, relativeDir), { recursive: true });
  entryCount += 1;
}

for (const relativePath of OPTIONAL_FILES) {
  const source = path.join(rootDir, relativePath);
  if (!existsSync(source)) {
    console.warn(
      "[build] WARNING: optional file not found: " +
        relativePath +
        " — Resume / CV buttons will 404 until it is added."
    );
    continue;
  }
  const target = path.join(outDir, relativePath);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(source, target);
  entryCount += 1;
}

const sizeKb = Math.round(directorySize(outDir) / 1024);
console.log(
  "[build] Static site written to " + outDir + " (" + entryCount + " entries, ~" + sizeKb + " KB)."
);
