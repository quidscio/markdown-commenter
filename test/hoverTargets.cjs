const { test } = require("node:test");
const assert = require("node:assert/strict");
const { HoverTargets } = require("../out/hoverTargets");
const uri = "file:///test.md";
function fixture(text = "before REVIEW after", start = 7, end = 13, limit) {
  const targets = new HoverTargets(limit);
  const token = targets.capture(uri, 1, start, end, text);
  let version = 1;
  return {
    targets,
    token,
    edit(changes) {
      for (const c of [...changes].sort(
        (a, b) => b.rangeOffset - a.rangeOffset,
      ))
        text =
          text.slice(0, c.rangeOffset) +
          c.text +
          text.slice(c.rangeOffset + c.rangeLength);
      targets.change(uri, ++version, changes);
    },
    resolve: () => targets.resolve(token, uri, version, text),
  };
}
test("hover follows multiple outside edits using UTF-16 offsets", () => {
  const f = fixture();
  f.edit([
    { rangeOffset: 19, rangeLength: 0, text: "tail" },
    { rangeOffset: 0, rangeLength: 6, text: "\u{1f642}" },
  ]);
  assert.deepEqual(f.resolve(), { start: 3, end: 9 });
  f.edit([{ rangeOffset: 0, rangeLength: 3, text: "" }]);
  assert.deepEqual(f.resolve(), { start: 0, end: 6 });
  f.edit([]);
  assert.deepEqual(f.resolve(), { start: 0, end: 6 });
});
test("boundary insertions stay outside the original occurrence", () => {
  const f = fixture();
  f.edit([
    { rangeOffset: 13, rangeLength: 0, text: "suffix" },
    { rangeOffset: 7, rangeLength: 0, text: "prefix" },
  ]);
  assert.deepEqual(f.resolve(), { start: 13, end: 19 });
});
test("overlap, deletion, and replace-with-identical-source retire the link", () => {
  for (const change of [
    { rangeOffset: 8, rangeLength: 0, text: "x" },
    { rangeOffset: 8, rangeLength: 1, text: "" },
    { rangeOffset: 0, rangeLength: 19, text: "" },
    { rangeOffset: 7, rangeLength: 6, text: "REVIEW" },
  ]) {
    const f = fixture();
    f.edit([change]);
    assert.equal(f.resolve(), undefined);
  }
});
test("copied identical occurrences are tracked separately and never retargeted", () => {
  const f = fixture("REVIEW REVIEW", 7, 13);
  f.edit([{ rangeOffset: 0, rangeLength: 0, text: "REVIEW " }]);
  assert.deepEqual(f.resolve(), { start: 14, end: 20 });
  f.edit([{ rangeOffset: 14, rangeLength: 6, text: "" }]);
  assert.equal(f.resolve(), undefined);
});
test("wrong document, missed changes, and altered source cannot resolve", () => {
  const f = fixture();
  assert.equal(
    f.targets.resolve(f.token, "file:///other.md", 1, "before REVIEW after"),
    undefined,
  );
  assert.equal(
    f.targets.resolve(f.token, uri, 2, "before REVIEW after"),
    undefined,
  );
  assert.equal(
    f.targets.resolve(f.token, uri, 1, "before CHANGED after"),
    undefined,
  );
  f.targets.change("file:///other.md", 10, []);
  assert.deepEqual(f.resolve(), { start: 7, end: 13 });
});
test("closed documents and evicted hovers do not retain actionable links", () => {
  const f = fixture(undefined, undefined, undefined, 1);
  f.targets.capture(uri, 1, 0, 1, "x");
  assert.equal(f.resolve(), undefined);
  const g = fixture();
  g.targets.close(uri);
  assert.equal(g.resolve(), undefined);
});
