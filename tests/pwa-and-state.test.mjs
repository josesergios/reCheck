import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(rootDir, rel), "utf-8");

test("manifest.json complies with strict Android/iOS PWA installability", () => {
  const manifest = JSON.parse(read("manifest.json"));

  assert.equal(manifest.id, "./");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);

  const expectedIcons = [
    { sizes: "192x192", purpose: "any" },
    { sizes: "192x192", purpose: "maskable" },
    { sizes: "512x512", purpose: "any" },
    { sizes: "512x512", purpose: "maskable" }
  ];

  for (const exp of expectedIcons) {
    const match = manifest.icons.find(
      (ic) => ic.sizes === exp.sizes && ic.purpose === exp.purpose && ic.type === "image/png"
    );
    assert.ok(match, `Missing PNG icon ${exp.sizes} (${exp.purpose})`);
    const iconFile = path.join(rootDir, match.src.replace(/^\.\//, ""));
    assert.ok(fs.existsSync(iconFile), `Icon file does not exist on disk: ${match.src}`);
    assert.ok(fs.statSync(iconFile).size > 500, `Icon file unexpectedly small: ${match.src}`);
  }
});

test("sw.js static assets all exist on disk and cache is versioned", () => {
  const sw = read("sw.js");
  assert.match(sw, /const CACHE_NAME = "checksync-static-v\d+";/);

  const match = sw.match(/const STATIC_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(match, "STATIC_ASSETS array not found in sw.js");

  const assets = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(assets.length >= 8, "Expected at least 8 core static assets");

  for (const asset of assets) {
    if (asset === "./") continue;
    const diskPath = path.join(rootDir, asset.replace(/^\.\//, ""));
    assert.ok(fs.existsSync(diskPath), `sw.js STATIC_ASSETS references missing file: ${asset}`);
  }

  // Ensures optional config won't break SW install when missing locally
  assert.match(sw, /Promise\.allSettled/);
});

test("index.html includes CSP, manifest, iOS icon, and accessible main region", () => {
  const html = read("index.html");
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /rel="manifest"\s+href="\.\/manifest\.json"/);
  assert.match(html, /rel="apple-touch-icon"[^>]*href="\.\/icons\/apple-touch-icon\.png"/);
  assert.ok(
    !html.includes('<main id="checklist-container" class="app-main" aria-live='),
    "main#checklist-container should not have aria-live"
  );
});

test("app.js security hygiene: no hardcoded admin email and no unsafe photoURL innerHTML", () => {
  const js = read("app.js");
  assert.ok(!js.includes("sergiovictor10"), "Personal admin email must not be hardcoded in app.js");
  assert.ok(
    !js.includes('innerHTML = user.photoURL'),
    "user.photoURL must not be interpolated into innerHTML"
  );
  assert.match(js, /persistentLocalCache/);
  assert.match(js, /function sanitizeItems\(/);
});
