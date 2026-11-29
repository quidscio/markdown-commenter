const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  md = require("markdown-it")({ html: true });
const { wrap } = require("../out/annotations");
test("renderer proof preserves inline notes, table cells and literal text", () => {
  for (const s of [
    "A " + wrap("**bold**", "<script>x</script> | **note**\nnext") + " end",
    "- " + wrap("[link](https://example.com)", "note"),
    "| A | B |\n|---|---|\n| " + wrap("word", "a|b") + " | c |",
  ]) {
    const html = md.render(s);
    assert.ok(html.includes('data-rmh-role="comment"'));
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
