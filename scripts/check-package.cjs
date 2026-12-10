const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const filename = `markdown-commenter-${require("../package.json").version}.vsix`;
const zip = new (require("adm-zip"))(filename),
  names = zip.getEntries().map((e) => e.entryName);
for (const n of [
  "package.json",
  "out/extension.js",
  "out/parseWorker.js",
  "media/preview.css",
  "README.md",
  "COMPATIBILITY.md",
  "THIRD_PARTY_NOTICES.md",
])
  assert.ok(
    names.some((x) => x.toLowerCase() === ("extension/" + n).toLowerCase()),
    n,
  );
for (const n of names)
  assert.ok(
    !/extension\/(src|test|scripts|node_modules|evidence|\.test-runtime)\//.test(
      n,
    ),
    n,
  );
fs.mkdirSync("evidence", { recursive: true });
fs.writeFileSync(
  "evidence/package.json",
  JSON.stringify(
    {
      filename,
      sha256: crypto
        .createHash("sha256")
        .update(fs.readFileSync(filename))
        .digest("hex"),
      files: names,
    },
    null,
    2,
  ),
);
console.log("Package contents verified.");
