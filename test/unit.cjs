const { test } = require("node:test"),
  assert = require("node:assert/strict");
const {
  wrap,
  reviews,
  removal,
  validateSelection,
} = require("../out/annotations");
function remove(s, r, kind = "removeBoth") {
  for (const e of removal(s, r, kind))
    s = s.slice(0, e.start) + e.text + s.slice(e.end);
  return s;
}
test("exact round trips preserve whitespace, Unicode and line endings", () => {
  for (const phrase of [
    "phrase",
    "😀 café",
    "**bold** and [link](https://example.com)",
    "wrapped\r\nprose",
  ]) {
    const s = "Before " + wrap(phrase, "note") + " after\r\n";
    const rs = reviews(s);
    assert.equal(rs.length, 1);
    assert.equal(remove(s, rs[0]), "Before " + phrase + " after\r\n");
  }
});
test("comment encoding decodes once including multiline, literal entities and pipes", () => {
  const note = "<x> **a** | &#10; \" '\nsecond";
  assert.equal(reviews("A " + wrap("B", note))[0].comment.note, note);
});
test("independent removal and duplicate occurrence identity", () => {
  const pair = wrap("word", "note"),
    s = pair + " " + pair;
  let r = reviews(s);
  assert.equal(r.length, 2);
  assert.equal(remove(s, r[0]), "word " + pair);
  let one = remove(pair, reviews(pair)[0], "removeHighlight");
  assert.equal(reviews(one)[0].comment.note, "note");
  assert.equal(remove(one, reviews(one)[0]), "word");
  one = remove(pair, reviews(pair)[0], "removeComment");
  assert.equal(remove(one, reviews(one)[0]), "word");
});
test("code and comments do not become reviews", () => {
  const pair = wrap("word", "note");
  for (const s of [
    "`" + pair + "`",
    "```html\n" + pair + "\n```",
    "<!-- " + pair + " -->",
    "    " + pair,
  ])
    assert.equal(reviews(s).length, 0, s);
});
test("selection boundaries reject code, links and cross blocks", () => {
  for (const [s, a, b] of [
    ["`code`", 1, 3],
    ["[hello](url)", 2, 4],
    ["a\n\nb", 0, 4],
    ["<sub>x</sub>", 5, 6],
  ])
    assert.throws(() => validateSelection(s, a, b));
  validateSelection("**bold**", 0, 8);
  validateSelection("abc", 0, 3);
});
test("tables and legacy patterns", () => {
  const s =
    "| A | B |\n|---|---|\n| " + wrap("text", "one|two\nthree") + " | x |";
  assert.equal(reviews(s).length, 1);
  assert.equal(reviews(s)[0].comment.note, "one|two\nthree");
  const old =
    '<mark>word</mark> <span style="color: #c06000;">[RMH: note]</span>';
  assert.equal(reviews(old)[0].comment.note, "note");
  assert.equal(remove(old, reviews(old)[0]), "word ");
});
test("future versions and malformed markup untouched", () => {
  assert.equal(
    reviews(wrap("x", "n").replaceAll('version="1"', 'version="2"')).length,
    0,
  );
  assert.equal(reviews('<mark data-rmh-version="1">x').length, 0);
});

const { reviewActions } = require("../out/actions");
test("action menu exposes Add at caret and Add with highlight for selection", () => {
  assert.deepEqual(
    reviewActions("plain words", 2, 2).map((x) => x.command),
    ["addComment", "navigateReviews"],
  );
  assert.deepEqual(
    reviewActions("plain words", 0, 5).map((x) => x.command),
    ["highlightAndComment", "highlightSelection", "navigateReviews"],
  );
});
test("action menu offers edit only for an existing comment and safe removals", () => {
  const pair = wrap("words", "note");
  assert.deepEqual(
    reviewActions(pair, 2, 2).map((x) => x.command),
    [
      "editComment",
      "removeComment",
      "removeHighlight",
      "removeBoth",
      "navigateReviews",
    ],
  );
  const only = wrap("words");
  assert.deepEqual(
    reviewActions(only, 2, 2).map((x) => x.command),
    ["removeHighlight", "navigateReviews"],
  );
  assert.deepEqual(
    reviewActions("`code`", 2, 2).map((x) => x.command),
    ["navigateReviews"],
  );
});
test("Ctrl+Alt+J is a standalone action-menu binding with no waiting chords", () => {
  const manifest = require("../package.json");
  assert.deepEqual(
    manifest.contributes.keybindings.map((x) => [x.key, x.command]),
    [["ctrl+alt+j", "markdownReview.showActions"]],
  );
});
