const fs = require("node:fs"),
  path = require("node:path"),
  { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, ".."),
  installed = process.argv.includes("--installed"),
  base = path.join(
    root,
    ".test-runtime",
    installed
      ? "installed-" + require("../package.json").version
      : "development",
  );
fs.mkdirSync(base, { recursive: true });
const exe =
  process.env.VSCODE_EXE ||
  (process.platform === "win32"
    ? path.join(
        process.env.LOCALAPPDATA,
        "Programs",
        "Microsoft VS Code",
        "Code.exe",
      )
    : "code");
const extensions = path.join(base, "extensions"),
  profile = path.join(base, "profile-" + Date.now());
fs.mkdirSync(extensions, { recursive: true });
if (installed) {
  const zip = new (require("adm-zip"))(
    path.join(
      root,
      `markdown-commenter-${require("../package.json").version}.vsix`,
    ),
  );
  const dir = path.join(
    extensions,
    "local.markdown-commenter-" + require("../package.json").version,
  );
  fs.mkdirSync(dir, { recursive: true });
  for (const ent of zip.getEntries()) {
    if (!ent.isDirectory && ent.entryName.startsWith("extension/")) {
      const dest = path.join(dir, ent.entryName.slice(10));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, ent.getData());
    }
  }
}
const report = path.join(
  root,
  "evidence",
  installed ? "installed.json" : "integration.json",
);
fs.mkdirSync(path.dirname(report), { recursive: true });
if (fs.existsSync(report)) fs.unlinkSync(report);
const args = [
  "--new-window",
  "--skip-welcome",
  "--skip-release-notes",
  "--disable-workspace-trust",
  `--user-data-dir=${profile}`,
  `--extensions-dir=${extensions}`,
  `--extensionTestsPath=${path.join(root, "out", "integration.js")}`,
];
// VS Code requires a development extension to start the API test runner. In installed mode
// use a separate empty observer, never override the production extension under test.
let dev = root;
if (installed) {
  dev = path.join(base, "observer");
  fs.mkdirSync(dev, { recursive: true });
  fs.writeFileSync(
    path.join(dev, "package.json"),
    JSON.stringify({
      name: "review-test-observer",
      publisher: "local",
      version: "0.0.1",
      engines: { vscode: "^1.143.0" },
    }),
  );
}
args.push(`--extensionDevelopmentPath=${dev}`, base);
const result = spawnSync(exe, args, {
  env: { ...process.env, REVIEW_RESULT: report },
  encoding: "utf8",
  timeout: 90000,
  windowsHide: true,
});
fs.writeFileSync(
  path.join(base, "host.log"),
  (result.stdout || "") + (result.stderr || ""),
);
if (fs.existsSync(report)) console.log(fs.readFileSync(report, "utf8"));
else
  console.error(
    result.error || result.stderr || "No test result; inspect host.log",
  );
process.exitCode = result.status === 0 && fs.existsSync(report) ? 0 : 1;
