import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const EXPECTED_OVERRIDES = {
  "@babel/core": "7.29.7",
  "@vercel/og": "1.1.0",
  "brace-expansion": "5.0.12",
  "minimatch": "11.0.10",
  "fast-uri": "3.1.9",
  "js-yaml": "4.3.2",
  "fflate@0.7.4": "0.7.5",
  nanoid: "3.3.18",
  "postcss": "8.5.25",
  "react-server-dom-webpack": "19.3.1",
  "sharp": "0.35.5",
  "source-map-js": "1.2.2",
  "undici": "7.30.1",
  "ws@8.21.0": "8.23.0",
};

async function readJson(name) {
  return JSON.parse(await readFile(resolve(ROOT, name), "utf8"));
}

test("pins every reviewed transitive security fix in the manifest and lockfile", async () => {
  const [manifest, lockfile] = await Promise.all([
    readJson("package.json"),
    readJson("package-lock.json"),
  ]);

  assert.equal(manifest.dependencies.next, "^16.4.5");
  assert.equal(manifest.devDependencies["eslint-config-next"], "^16.4.2");
  assert.equal(manifest.devDependencies.vinext, "0.0.45");
  assert.equal(manifest.devDependencies.vite, "8.3.7");
  assert.deepEqual(manifest.overrides, EXPECTED_OVERRIDES);
  assert.equal(
    manifest.scripts["security:audit"],
    "node scripts/security-audit.mjs",
  );
  assert.equal(lockfile.packages["node_modules/next"].version, "16.4.5");
  assert.equal(lockfile.packages["node_modules/@babel/core"].version, "7.29.7");
  // @vercel/og bundles Satori into both its Node and edge entry points.
  assert.equal(lockfile.packages["node_modules/@vercel/og"].version, "1.1.0");
  assert.equal(lockfile.packages["node_modules/satori"].version, "0.65.0");
  assert.equal(lockfile.packages["node_modules/brace-expansion"].version, "5.0.12");
  assert.equal(lockfile.packages["node_modules/minimatch"].version, "11.0.10");
  assert.equal(lockfile.packages["node_modules/react"].version, "19.3.1");
  assert.equal(lockfile.packages["node_modules/react-dom"].version, "19.3.1");
  assert.equal(lockfile.packages["node_modules/react-server-dom-webpack"].version, "19.3.1");
  assert.equal(lockfile.packages["node_modules/fast-uri"].version, "3.1.9");
  assert.equal(lockfile.packages["node_modules/js-yaml"].version, "4.3.2");
  assert.equal(lockfile.packages["node_modules/nanoid"].version, "3.3.18");
  assert.equal(lockfile.packages["node_modules/postcss"].version, "8.5.25");
  assert.equal(lockfile.packages["node_modules/next/node_modules/postcss"], undefined);
  assert.equal(lockfile.packages["node_modules/sharp"].version, "0.35.5");
  assert.equal(lockfile.packages["node_modules/source-map-js"].version, "1.2.2");
  assert.equal(lockfile.packages["node_modules/undici"].version, "7.30.1");
  assert.equal(lockfile.packages["node_modules/vinext"].version, "0.0.45");
  assert.equal(lockfile.packages["node_modules/vite"].version, "8.3.7");
  assert.equal(lockfile.packages["node_modules/ws"].version, "8.23.0");
  assert.equal(lockfile.packages["node_modules/image-size"], undefined);
  // No unpatched brace-expansion leftovers after the global override.
  for (const [path, entry] of Object.entries(lockfile.packages)) {
    if (path.endsWith("node_modules/brace-expansion")) {
      assert.equal(entry.version, "5.0.12", path);
    }
    if (path.endsWith("node_modules/nanoid")) {
      assert.equal(entry.version, "3.3.18", path);
    }
    if (path.endsWith("node_modules/js-yaml")) {
      assert.equal(entry.version, "4.3.2", path);
    }
    if (path.endsWith("node_modules/fflate")) {
      const [major, minor, patch] = entry.version.split(".").map(Number);
      if (major === 0 && minor === 7) {
        assert.ok(
          patch >= 5,
          `vulnerable fflate ${entry.version} at ${path}; expected >= 0.7.5 in 0.7.x`,
        );
      } else {
        assert.ok(
          major > 0 || minor > 7 || (minor === 8 && patch >= 3),
          `unexpected fflate ${entry.version} at ${path}`,
        );
      }
    }
    if (path.endsWith("node_modules/image-size")) {
      assert.fail(`unexpected image-size lock entry: ${path}`);
    }
  }

  const sharpPlatformPackages = Object.entries(lockfile.packages).filter(
    ([path]) =>
      /^node_modules\/@img\/sharp-[^/]+$/.test(path) &&
      !path.startsWith("node_modules/@img/sharp-libvips-"),
  );
  const libvipsPackages = Object.entries(lockfile.packages).filter(([path]) =>
    path.startsWith("node_modules/@img/sharp-libvips-"),
  );
  assert.ok(sharpPlatformPackages.length >= 10);
  assert.ok(libvipsPackages.length >= 8);
  assert.ok(sharpPlatformPackages.every(([, entry]) => entry.version === "0.35.5"));
  assert.ok(libvipsPackages.every(([, entry]) => entry.version === "1.3.4"));
});

test("keeps the patched PostCSS, URI, YAML, glob, and image paths operational", async () => {
  const [{ default: postcss }, { default: sharp }, { default: fastUri }, yaml] =
    await Promise.all([
      import("postcss"),
      import("sharp"),
      import("fast-uri"),
      import("js-yaml"),
    ]);

  const maliciousCss =
    'body { content: "</style><script>alert(1)</script><style>"; }';
  const renderedCss = postcss.parse(maliciousCss).toResult().css;
  assert.doesNotMatch(renderedCss, /<\/style>/i);

  const uri = "http://evil.example\\@allowed.example";
  assert.match(fastUri.parse(uri).error ?? "", /literal backslash/i);

  assert.deepEqual(
    yaml.load("base: &base {enabled: true}\nmerged: {<<: *base, name: ok}\n"),
    {
      base: { enabled: true },
      merged: { enabled: true, name: "ok" },
    },
  );

  const braceExpansion = require("brace-expansion");
  assert.equal(typeof braceExpansion.expand, "function");
  assert.deepEqual(braceExpansion.expand("a{},{},b"), ["a{},{},b"]);
  const { Minimatch } = require("minimatch");
  const files = new Minimatch("app/**/*.{ts,tsx}");
  assert.ok(files.match("app/page.tsx"));
  assert.ok(!files.match("app/globals.css"));

  const image = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 4,
      background: { r: 1, g: 2, b: 3, alpha: 1 },
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  assert.deepEqual(
    { format: image.info.format, width: image.info.width, height: image.info.height },
    { format: "png", width: 2, height: 2 },
  );
});

test("renders a PNG through the vinext Open Graph shim", async () => {
  const [{ createElement }, { ImageResponse }, { default: sharp }] = await Promise.all([
    import("react"),
    import("vinext/shims/og"),
    import("sharp"),
  ]);
  const response = new ImageResponse(createElement("div", null, "Tsugite"), {
    width: 160,
    height: 80,
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  const { format, width, height } = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  assert.deepEqual({ format, width, height }, { format: "png", width: 160, height: 80 });
});
