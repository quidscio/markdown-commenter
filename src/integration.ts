import * as v from "vscode";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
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
  // Execute the actual command URI returned by our hover provider. The caret
  // deliberately points elsewhere so this cannot pass by using the menu path.
  const hoverRemove = async (d: v.TextDocument, offset: number) => {
    const hovers = await v.commands.executeCommand<v.Hover[]>(
      "vscode.executeHoverProvider",
      d.uri,
      d.positionAt(offset),
    );
    const markdown = hovers
      .flatMap((h) => h.contents)
      .map((c) => (typeof c === "string" ? c : "value" in c ? c.value : ""))
      .join("\n");
    const match = /command:markdownReview\.removeBoth\?([^\s)]+)/.exec(
      markdown,
    );
    assert.ok(match, "Hover must expose the Remove Both command");
    // Include URI parsing and the command opener's second decode; reading the
    // raw JSON query alone misses percent-escape corruption of file URIs.
    const command = v.Uri.parse(
      `command:markdownReview.removeBoth?${match[1]}`,
    );
    try {
      return JSON.parse(decodeURIComponent(command.query));
    } catch {
      return JSON.parse(command.query);
    }
  };
  for (const fixture of [
    ...fixtures,
    '<mark data-rmh2="1234abcd">word</mark><span data-rmh2="1234abcd"> [RMH: note]</span>',
  ]) {
    const source = "Before\n\n" + fixture + "\n\nAfter";
    const d = await v.workspace.openTextDocument({
      language: "markdown",
      content: source,
    });
    const editor = await v.window.showTextDocument(d);
    const args = await hoverRemove(d, source.indexOf("<mark") + 2);
    await editor.edit((b) => {
      b.insert(new v.Position(0, 0), "Unrelated edit\n\n");
      b.insert(d.positionAt(source.length), " outside review");
    });
    const beforeRemoval = d.getText();
    editor.selection = new v.Selection(0, 0, 0, 0);
    await v.commands.executeCommand("markdownReview.removeBoth", ...args);
    assert.equal(
      d.getText(),
      beforeRemoval.replace(
        fixture,
        fixture.includes("data-rmh") ? "word" : "word ",
      ),
      "Hover removal survives unrelated edits and targets the hovered occurrence",
    );
    await v.commands.executeCommand("undo");
    assert.equal(
      d.getText(),
      beforeRemoval,
      "Hover removal is one undoable edit",
    );
    const caret = d.positionAt(beforeRemoval.indexOf("<mark") + 2);
    editor.selection = new v.Selection(caret, caret);
    await v.commands.executeCommand("markdownReview.removeBoth");
    assert.equal(
      d.getText(),
      beforeRemoval.replace(
        fixture,
        fixture.includes("data-rmh") ? "word" : "word ",
      ),
      "Caret and hover paths remove exactly the same components",
    );
  }
  const fileDirectory = fs.mkdtempSync(
    path.join(__dirname, "..", ".test-runtime", "hover-file-"),
  );
  const filePath = path.join(fileDirectory, "review note # percent%25.md");
  fs.writeFileSync(filePath, fixtures[0]);
  const fileDoc = await v.workspace.openTextDocument(v.Uri.file(filePath));
  const fileEditor = await v.window.showTextDocument(fileDoc);
  const fileArgs = await hoverRemove(fileDoc, 2);
  const fileEnd = fileDoc.positionAt(fileDoc.getText().length);
  fileEditor.selection = new v.Selection(fileEnd, fileEnd);
  await v.commands.executeCommand("markdownReview.removeBoth", ...fileArgs);
  assert.equal(
    fileDoc.getText(),
    "word",
    "File-backed hover survives the command opener's decoding",
  );
  await v.commands.executeCommand("undo");
  assert.equal(fileDoc.getText(), fixtures[0]);
  const compact =
    '<mark data-rmh2="1234abcd">word</mark><span data-rmh2="1234abcd"> [RMH: note]</span>';
  for (const scenario of ["duplicate", "deleted", "changed", "code"]) {
    const source = compact + "\n\n" + compact;
    const d = await v.workspace.openTextDocument({
      language: "markdown",
      content: source,
    });
    const editor = await v.window.showTextDocument(d);
    const start = source.lastIndexOf("<mark");
    const args = await hoverRemove(d, start + 2);
    await editor.edit((b) => {
      if (scenario === "deleted")
        b.delete(new v.Range(d.positionAt(start), d.positionAt(source.length)));
      else if (scenario === "changed")
        b.insert(d.positionAt(source.lastIndexOf("note")), "changed ");
      else if (scenario === "code") {
        b.insert(d.positionAt(start), "```html\n");
        b.insert(d.positionAt(source.length), "\n```");
      } else b.insert(new v.Position(0, 0), "Outside\n\n");
    });
    const beforeRemoval = d.getText();
    // Exercise editor switching as well as rejecting an unrelated current caret.
    const other = await v.workspace.openTextDocument({
      language: "markdown",
      content: "Other document",
    });
    await v.window.showTextDocument(other);
    await v.commands.executeCommand("markdownReview.removeBoth", ...args);
    assert.equal(other.getText(), "Other document");
    assert.equal(
      d.getText(),
      scenario === "duplicate"
        ? "Outside\n\n" + compact + "\n\nword"
        : beforeRemoval,
      `Hover occurrence safety: ${scenario}`,
    );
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
  const longDoc = await v.workspace.openTextDocument({
    language: "markdown",
    content: Array.from(
      { length: 240 },
      (_, i) => `Paragraph ${i} with phrase.\n`,
    ).join("\n"),
  });
  const longEditor = await v.window.showTextDocument(longDoc);
  longEditor.selection = new v.Selection(290, 19, 290, 25);
  const top = new v.Position(260, 0);
  const waitForTop = async () => {
    const deadline = Date.now() + 3000;
    while (
      !longEditor.visibleRanges[0]?.start.isEqual(top) &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.ok(
      longEditor.visibleRanges[0]?.start.isEqual(top),
      `Expected top ${top.line}; got ${longEditor.visibleRanges[0]?.start.line}`,
    );
  };
  await v.commands.executeCommand("editorScroll", {
    to: "up",
    by: "line",
    value: longDoc.lineCount,
    revealCursor: false,
  });
  await v.commands.executeCommand("editorScroll", {
    to: "down",
    by: "line",
    value: top.line,
    revealCursor: false,
  });
  await waitForTop();
  await v.commands.executeCommand("markdownReview.highlightSelection");
  assert.ok(longDoc.getText().includes(">phrase</mark>"));
  await waitForTop();
  // Give later layout/refocus notifications time to arrive before asserting again.
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.ok(longEditor.visibleRanges[0]?.start.isEqual(top));
  // These settings belong to the runner's disposable profile, not the user's.
  await v.workspace
    .getConfiguration("editor")
    .update("wordWrap", "on", v.ConfigurationTarget.Global);
  const wrappedDoc = await v.workspace.openTextDocument({
    language: "markdown",
    content: Array.from(
      { length: 120 },
      (_, i) =>
        `Paragraph ${i} with phrase. ${"More prose to wrap. ".repeat(60)}\n`,
    ).join("\n"),
  });
  const wrappedEditor = await v.window.showTextDocument(wrappedDoc);
  wrappedEditor.selection = new v.Selection(150, 18, 150, 24);
  const wrappedTarget = new v.Position(120, 800);
  wrappedEditor.revealRange(
    new v.Range(wrappedTarget, wrappedTarget),
    v.TextEditorRevealType.AtTop,
  );
  const layoutDeadline = Date.now() + 3000;
  while (
    (wrappedEditor.visibleRanges[0]?.start.line !== 120 ||
      !wrappedEditor.visibleRanges[0]?.start.character) &&
    Date.now() < layoutDeadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const wrappedTop = wrappedEditor.visibleRanges[0]?.start;
  assert.ok(
    wrappedTop && wrappedTop.line === 120 && wrappedTop.character > 0,
    "Wrapped viewport must start inside a source line",
  );
  await v.commands.executeCommand("markdownReview.highlightSelection");
  const restoreDeadline = Date.now() + 3000;
  while (
    !wrappedEditor.visibleRanges[0]?.start.isEqual(wrappedTop) &&
    Date.now() < restoreDeadline
  ) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.ok(
    wrappedEditor.visibleRanges[0]?.start.isEqual(wrappedTop),
    "Wrapped source row stays at the top after editing",
  );
  fs.mkdirSync(path.dirname(process.env.REVIEW_RESULT!), { recursive: true });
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
          "file-backed hover with escaped filename, URI parsing and command-opener decoding",
          "real hover command links survive unrelated edits for v1, v2 and legacy; caret parity and one-step undo",
          "hover targets survive editor switches and distinguish copied occurrences; changed, deleted and code-fenced targets are rejected",
          "independent owned and legacy removal with undo/redo",
          "built-in Ctrl+Alt+J prefix conflict audit",
          "v1 compact conversion, exact single undo/redo, and unchanged legacy snippets",
          "top visible source position retained after an annotation edit in a long document",
          "top wrapped row retained with word wrap enabled in a long document",
        ],
      },
      null,
      2,
    ),
  );
}
