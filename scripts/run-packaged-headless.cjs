const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const version = require("../package.json").version;
const root = path.resolve(__dirname, "..");
const artifact = path.join(root, `markdown-commenter-${version}.vsix`);
const zip = new (require("adm-zip"))(artifact);
const dir = path.join(root, ".test-runtime", `packaged-headless-${version}`);
fs.mkdirSync(dir, { recursive: true });
const bundle = path.join(dir, "extension.cjs");
fs.writeFileSync(bundle, zip.readFile("extension/out/extension.js"));
fs.writeFileSync(
  path.join(dir, "parseWorker.js"),
  zip.readFile("extension/out/parseWorker.js"),
);
const result = spawnSync(process.execPath, ["--test", "test/viewport.cjs"], {
  cwd: root,
  env: { ...process.env, REVIEW_BUNDLE: bundle },
  encoding: "utf8",
  windowsHide: true,
  timeout: 60000,
});
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
const passed = result.status === 0;
fs.mkdirSync(path.join(root, "evidence"), { recursive: true });
fs.writeFileSync(
  path.join(root, "evidence", "packaged-headless.json"),
  JSON.stringify(
    {
      version,
      passed,
      node: process.version,
      platform: process.platform,
      passedTests: Number(/# pass (\d+)/.exec(result.stdout || "")?.[1] || 0),
      vsixSha256: crypto
        .createHash("sha256")
        .update(fs.readFileSync(artifact))
        .digest("hex"),
      coverage:
        "Packaged production commands and hover links in a simulated VS Code host, including command-opener decoding",
      limits:
        "No editor process, real UI click, or real extension-host integration in this run",
    },
    null,
    2,
  ),
);
process.exitCode = passed ? 0 : 1;
