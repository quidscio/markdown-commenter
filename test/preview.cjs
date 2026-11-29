const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  md = require("markdown-it")({ html: true, linkify: true });
const { wrap } = require("../out/annotations");
test("renderer proof preserves inline notes, table cells and literal text", () => {
  for (const s of [
    "A " + wrap("**bold**", "<script>x</script> | **note**\nnext") + " end",
    "- " + wrap("[link](https://example.com)", "note"),
    "| A | B |\n|---|---|\n| " + wrap("word", "a|b") + " | c |",
  ]) {
    const html = md.render(s);
    assert.ok(html.includes("<span data-rmh2="));
    assert.ok(!html.includes("<script>"));
    assert.ok(!html.includes("<strong>note</strong>"));
  }
  assert.equal(
    (
      md
        .render("| A | B |\n|---|---|\n| " + wrap("word", "a|b") + " | c |")
        .match(/<td>/g) || []
    ).length,
    2,
  );
});

test("compact literal punctuation and autolink-looking notes render as text", () => {
  const note =
    "Why? Yes. www.example.com https://example.com user@example.com [x](url) **bold** ~strike~ | <tag>";
  const html = md.render(wrap("phrase", note));
  assert.ok(!html.includes("<a "));
  assert.ok(!html.includes("<strong>"));
  assert.ok(!html.includes("<tag>"));
  assert.ok(html.includes("Why? Yes."));
});
