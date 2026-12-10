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
test("review detection accepts mixed-case and multiline tags on their own", () => {
  const highlight = reviews("Text <MaRk>passage</mArK>.");
  assert.equal(highlight.length, 1);
  assert.equal(highlight[0].highlight.legacy, true);
  const note = reviews('Text <SPAN\ndata-rmh2="01234567"> [RMH: note]</span>.');
  assert.equal(note.length, 1);
  assert.equal(note[0].comment.note, "note");
  assert.deepEqual(reviews("Plain text with <sub>other HTML</sub>."), []);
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
    reviews(
      wrap("x", "n").replaceAll(
        "data-rmh2=",
        'data-rmh-version="9" data-rmh-id=',
      ),
    ).length,
    0,
  );
  assert.equal(reviews('<mark data-rmh-version="1">x').length, 0);
});

const { reviewActions } = require("../out/actions");
test("plain prose remains reviewable after links, code and unclosed path placeholders", () => {
  const prefix =
    "See [log](<C:/two words/log.md>) and <https://example.org>.\n\n" +
    "Use logs/<case-id>/output. Ignore `<script>` in this example.\n\n";
  const text = prefix + "adff";
  assert.deepEqual(
    reviewActions(text, prefix.length, text.length).map((x) => x.command),
    ["highlightAndComment", "highlightSelection", "navigateReviews"],
  );
  assert.ok(
    reviewActions(text, prefix.length + 1, prefix.length + 1).some(
      (x) => x.command === "addComment",
    ),
  );
  const annotated = prefix + wrap("adff", "note");
  const found = reviews(annotated);
  assert.equal(found.length, 1);
  assert.equal(found[0].comment.note, "note");
  assert.equal(remove(annotated, found[0]), text);
});
test("real HTML protects its content while Markdown code examples cannot close it", () => {
  for (const text of [
    "pre <sub>example `</sub>` protected</sub>",
    "<div>\n\nprotected\n\n</div>",
    "path/<case-id>/protected",
  ]) {
    const start = text.indexOf("protected");
    assert.throws(() => validateSelection(text, start, start + 9));
    assert.equal(
      reviews(text.replace("protected", wrap("protected", "note"))).length,
      0,
    );
  }
});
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

const { comment, compactConversion, compactId } = require("../out/annotations");
const oldPair =
  '<mark data-rmh-version="1" data-rmh-id="old-id" data-rmh-role="highlight">Exact **words**\r\nnext line</mark><span data-rmh-version="1" data-rmh-id="old&#45;id" data-rmh-role="comment" data-rmh-author="A: B" style="color: #c06000;"> [A: B: Why&#63; &#10;A sentence&#46; &#38;#10;]</span>';
function convert(s) {
  const result = compactConversion(s);
  for (const e of result.edits.sort((a, b) => b.start - a.start))
    s = s.slice(0, e.start) + e.text + s.slice(e.end);
  return { text: s, count: result.count };
}
test("compact storage removes repeated metadata and preserves readable punctuation", () => {
  const s = wrap("words", 'Why? A sentence. "quoted" — café!');
  assert.match(
    s,
    /^<mark data-rmh2="[a-f0-9]{8}">words<\/mark><span data-rmh2="[a-f0-9]{8}">/,
  );
  assert.ok(s.includes('Why? A sentence. "quoted" — café!'));
  assert.ok(!s.includes("style="));
  assert.ok(!s.includes("data-rmh-version"));
  assert.equal(reviews(s)[0].comment.note, 'Why? A sentence. "quoted" — café!');
  const ids = new Set();
  for (let i = 0; i < 200; i++) {
    const id = compactId([...ids].join(" "));
    assert.ok(!ids.has(id));
    ids.add(id);
  }
});
test("v1 conversion preserves passage, author, note and surrounding CRLF, and is idempotent", () => {
  const before = "Before\r\n\r\n" + oldPair + " after\r\n",
    r = reviews(before)[0],
    result = convert(before),
    after = reviews(result.text)[0];
  assert.equal(result.count, 1);
  assert.equal(after.comment.note, r.comment.note);
  assert.equal(after.comment.author, "A: B");
  assert.equal(
    result.text.slice(after.highlight.innerStart, after.highlight.innerEnd),
    before.slice(r.highlight.innerStart, r.highlight.innerEnd),
  );
  assert.equal(remove(result.text, after), remove(before, r));
  assert.equal(compactConversion(result.text).edits.length, 0);
  assert.ok(result.text.length < before.length);
  assert.equal(
    reviews(
      comment(after.comment.note, after.comment.author, after.comment.id),
    )[0].comment.author,
    "A: B",
  );
});
test("conversion separates copied IDs and preserves standalone components", () => {
  const result = convert(oldPair + "\n\n" + oldPair),
    rs = reviews(result.text);
  assert.equal(result.count, 2);
  assert.notEqual(rs[0].highlight.id, rs[1].highlight.id);
  for (const s of [
    '<mark data-rmh-version="1" data-rmh-id="x" data-rmh-role="highlight">words</mark>',
    comment("note", "RMH", "x", 1),
  ]) {
    const converted = convert(s);
    assert.equal(converted.count, 1);
    assert.equal(reviews(converted.text).length, 1);
  }
  const v1 = reviews(oldPair)[0].comment;
  const edited = comment("Updated? Yes.", v1.author, v1.id, 1);
  assert.equal(reviews(edited)[0].comment.format, 1);
});
test("conversion leaves legacy, unknown versions, code and unrelated HTML unchanged", () => {
  const inline = oldPair.replaceAll("\r\n", " "),
    legacy =
      '<mark>words</mark> <span style="color: #c06000;">[RMH: note]</span>';
  for (const s of [
    legacy,
    "`" + inline + "`",
    "```html\n" + oldPair + "\n```",
    "<!-- " + oldPair + " -->",
    oldPair.replaceAll('version="1"', 'version="3"'),
    "<sub>unrelated</sub>",
    wrap("compact", "already"),
  ])
    assert.equal(convert(s).text, s);
});
