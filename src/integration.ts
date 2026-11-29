import * as v from "vscode";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
export async function run() {
  const ext = v.extensions.getExtension("local.markdown-commenter");
  assert.ok(ext);
  await ext.activate();
  const doc = await v.workspace.openTextDocument({
    language: "markdown",
    content: "Before phrase after\r\n",
  });
  const e = await v.window.showTextDocument(doc);
  e.selection = new v.Selection(doc.positionAt(7), doc.positionAt(13));
  // Context menus pass a document URI; it must not be mistaken for a hover target.
  await v.commands.executeCommand("markdownReview.highlightSelection", doc.uri);
  assert.ok(doc.getText().includes("<mark"));
  assert.equal(doc.isDirty, true);
  await v.commands.executeCommand("undo");
  assert.equal(doc.getText(), "Before phrase after\r\n");
  const fixtures = [
    '<mark data-rmh-version="1" data-rmh-id="test" data-rmh-role="highlight">word</mark><span data-rmh-version="1" data-rmh-id="test" data-rmh-role="comment" data-rmh-author="RMH"> [RMH: note]</span>',
    '<mark>word</mark> <span style="color: #c06000;">[RMH: note]</span>',
  ];
  for (const fixture of fixtures) {
    const d = await v.workspace.openTextDocument({
      language: "markdown",
      content: fixture,
    });
    const editor = await v.window.showTextDocument(d);
    editor.selection = new v.Selection(0, 2, 0, 2);
    await v.commands.executeCommand("markdownReview.removeHighlight");
    assert.ok(d.getText().startsWith("word"));
    assert.ok(d.getText().includes("span"));
    editor.selection = new v.Selection(
      0,
      d.getText().indexOf("<span") + 2,
      0,
      d.getText().indexOf("<span") + 2,
    );
    await v.commands.executeCommand("markdownReview.removeComment");
    assert.equal(d.getText(), fixture.includes("data-rmh") ? "word" : "word ");
    await v.commands.executeCommand("undo");
    assert.ok(d.getText().includes("span"));
    await v.commands.executeCommand("redo");
    assert.ok(!d.getText().includes("span"));
  }
  await v.commands.executeCommand(
    "workbench.action.openDefaultKeybindingsFile",
  );
  const defaults = v.window.activeTextEditor?.document.getText() || "";
  assert.ok(
    defaults.includes("key"),
    "Default keybinding audit must read the actual editor document",
  );
  const conflicts = defaults
    .split("\n")
    .filter(
      (line) =>
        /"key"\s*:\s*"ctrl\+alt\+j(?: |")/i.test(line) &&
        !line.includes("markdownReview."),
    );
  assert.equal(
    conflicts.length,
    0,
    `Built-in prefix conflicts: ${conflicts.join("\n")}`,
  );
  await v.window.showTextDocument(doc);
  await v.commands.executeCommand("redo");
  assert.ok(doc.getText().includes("<mark"));
  e.selection = new v.Selection(doc.positionAt(10), doc.positionAt(10));
  await v.commands.executeCommand("markdownReview.removeBoth");
  assert.equal(doc.getText(), "Before phrase after\r\n");
  const commands = await v.commands.getCommands();
  const original =
    "Before\r\n\r\n" + fixtures[0] + "\r\n\r\n" + fixtures[1] + "\r\n";
  const migrationDoc = await v.workspace.openTextDocument({
    language: "markdown",
    content: original,
  });
  await v.window.showTextDocument(migrationDoc);
  await v.commands.executeCommand("markdownReview.convertToCompact");
  const migrated = migrationDoc.getText();
  assert.ok(migrated.includes("data-rmh2="));
  assert.ok(!migrated.includes("data-rmh-version="));
  assert.ok(
    migrated.includes(fixtures[1]),
    "Legacy snippet stays byte-for-byte unchanged",
  );
  assert.ok(migrationDoc.isDirty);
  await v.commands.executeCommand("undo");
  assert.equal(
    migrationDoc.getText(),
    original,
    "One undo restores the entire original source",
  );
  await v.commands.executeCommand("redo");
  assert.equal(
    migrationDoc.getText(),
    migrated,
    "Redo restores the exact converted IDs and text",
  );
  assert.equal(
    commands.filter((c) => c.startsWith("markdownReview.")).length,
    10,
  );
  fs.mkdirSync("evidence", { recursive: true });
  fs.writeFileSync(
    process.env.REVIEW_RESULT!,
    JSON.stringify(
      {
        passed: true,
        version: v.version,
        extensionPath: ext.extensionPath,
        checks: [
          "activation",
          "10 commands",
          "highlight",
          "undo",
          "redo",
          "removeBoth",
          "unsaved text preservation",
          "context-menu URI argument regression",
          "independent owned and legacy removal with undo/redo",
          "built-in Ctrl+Alt+J prefix conflict audit",
          "v1 compact conversion, exact single undo/redo, and unchanged legacy snippets",
        ],
      },
      null,
      2,
    ),
  );
}
