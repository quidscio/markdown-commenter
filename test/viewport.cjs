const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { reviews } = require("../out/annotations");

// Exercise the registered commands, menu, webview messages and document edits.
// Model the viewport reset when VS Code refocuses a document or changes panes.
function host({
  selection = true,
  cancel,
  mutate = false,
  topCharacter = 0,
  documentUri = "file:///viewport.md",
  initialText,
} = {}) {
  class Position {
    constructor(line, character) {
      this.line = line;
      this.character = character;
    }
    isEqual(other) {
      return this.line === other.line && this.character === other.character;
    }
  }
  class Range {
    constructor(start, end) {
      this.start = start;
      this.end = end;
    }
  }
  class Selection extends Range {}
  const disposable = { dispose() {} };
  const changes = new Set();
  const visibility = new Set();
  const commands = new Map();
  const warnings = [];
  let hoverProvider;
  const closed = new Set();
  let text =
    initialText ??
    Array.from({ length: 240 }, (_, i) => `Paragraph ${i} with phrase.\n`).join(
      "\n",
    );
  const original = text;
  const doc = {
    uri: { scheme: documentUri.split(":")[0], toString: () => documentUri },
    languageId: "markdown",
    version: 1,
    isClosed: false,
    get lineCount() {
      return text.split("\n").length;
    },
    getText: () => text,
    offsetAt: (p) =>
      text
        .split("\n")
        .slice(0, p.line)
        .reduce((n, l) => n + l.length + 1, 0) + p.character,
    positionAt: (offset) => {
      const lines = text.slice(0, offset).split("\n");
      return new Position(lines.length - 1, lines.at(-1).length);
    },
  };
  const top = new Position(260, topCharacter);
  const editor = {
    document: doc,
    viewColumn: 1,
    selection: new Selection(
      new Position(290, 19),
      new Position(290, selection ? 25 : 19),
    ),
    get selections() {
      return [this.selection];
    },
    visibleRanges: [new Range(top, new Position(320, 0))],
    setDecorations() {},
    revealRange(range) {
      // UI visibility notifications arrive after the extension-host promise.
      setImmediate(() => {
        this.visibleRanges = [new Range(range.start, range.end)];
      });
    },
    async edit(build) {
      const edits = [];
      build({
        replace: (range, inserted) =>
          edits.push({
            rangeOffset: doc.offsetAt(range.start),
            rangeLength: doc.offsetAt(range.end) - doc.offsetAt(range.start),
            text: inserted,
          }),
      });
      for (const edit of edits.sort((a, b) => b.rangeOffset - a.rangeOffset)) {
        text =
          text.slice(0, edit.rangeOffset) +
          edit.text +
          text.slice(edit.rangeOffset + edit.rangeLength);
      }
      doc.version++;
      for (const listener of changes)
        listener({ document: doc, contentChanges: edits });
      return true;
    },
  };
  const resetViewport = () => {
    editor.visibleRanges = [
      new Range(new Position(40, 0), new Position(84, 0)),
    ];
  };
  const window = {
    activeTextEditor: editor,
    visibleTextEditors: [editor],
    createOutputChannel: () => disposable,
    createTextEditorDecorationType: () => disposable,
    onDidChangeVisibleTextEditors: () => disposable,
    onDidChangeTextEditorVisibleRanges(listener) {
      visibility.add(listener);
      return { dispose: () => visibility.delete(listener) };
    },
    showWarningMessage: (message) => warnings.push(message),
    async showTextDocument(d, options) {
      assert.equal(d, doc);
      resetViewport();
      window.activeTextEditor = editor;
      if (options?.selection) editor.selection = options.selection;
      return editor;
    },
    async showQuickPick(items) {
      resetViewport();
      return cancel === "menu"
        ? undefined
        : items.find(
            (i) =>
              i.command === (selection ? "highlightAndComment" : "addComment"),
          );
    },
    createWebviewPanel() {
      resetViewport();
      window.activeTextEditor = undefined;
      let receive, onDispose;
      return {
        webview: {
          html: "",
          onDidReceiveMessage(listener) {
            receive = listener;
            queueMicrotask(() => {
              if (mutate) {
                text = "External change\n" + text;
                doc.version++;
                for (const listener of changes)
                  listener({
                    document: doc,
                    contentChanges: [
                      {
                        rangeOffset: 0,
                        rangeLength: 0,
                        text: "External change\n",
                      },
                    ],
                  });
              }
              receive(
                cancel === "note"
                  ? { type: "cancel" }
                  : { type: "apply", text: "Review note\nsecond line" },
              );
            });
            return disposable;
          },
          postMessage() {},
        },
        onDidDispose(listener) {
          onDispose = listener;
          return disposable;
        },
        dispose() {
          resetViewport();
          window.activeTextEditor = editor;
          onDispose?.();
        },
      };
    },
  };
  const vscode = {
    Position,
    Range,
    Selection,
    MarkdownString: class {
      value = "";
      appendText(text) {
        this.value += text;
      }
      appendMarkdown(text) {
        this.value += text;
      }
    },
    Hover: class {
      constructor(contents, range) {
        this.contents = [contents];
        this.range = range;
      }
    },
    ThemeColor: class {},
    TextEditorRevealType: { AtTop: 3 },
    ViewColumn: { Beside: -2 },
    window,
    workspace: {
      isTrusted: true,
      textDocuments: [doc],
      getConfiguration: () => ({ get: (_, fallback) => fallback }),
      onDidChangeConfiguration: () => disposable,
      onDidCloseTextDocument(listener) {
        closed.add(listener);
        return { dispose: () => closed.delete(listener) };
      },
      onDidChangeTextDocument(listener) {
        changes.add(listener);
        return { dispose: () => changes.delete(listener) };
      },
    },
    commands: {
      async executeCommand(name, args) {
        assert.equal(name, "editorScroll");
        assert.equal(args.revealCursor, false);
        const start = editor.visibleRanges[0].start;
        const next =
          args.by === "line"
            ? new Position(
                Math.max(
                  0,
                  Math.min(
                    doc.lineCount - 1,
                    start.line + (args.to === "up" ? -args.value : args.value),
                  ),
                ),
                0,
              )
            : new Position(start.line, start.character + 13);
        // The command changes the UI before its notification reaches the host.
        editor.visibleRanges = [new Range(next, next)];
        setImmediate(() => {
          for (const listener of visibility) listener({ textEditor: editor });
        });
      },
      registerCommand(name, run) {
        commands.set(name, run);
        return disposable;
      },
    },
    languages: {
      registerHoverProvider: (_, provider) => {
        hoverProvider = provider;
        return disposable;
      },
    },
    env: {},
  };
  const module = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(
      process.env.REVIEW_BUNDLE || require.resolve("../out/extension"),
      "utf8",
    ),
    {
      module,
      exports: module.exports,
      require: (name) => (name === "vscode" ? vscode : require(name)),
      performance,
      Buffer,
      setTimeout,
      clearTimeout,
    },
  );
  module.exports.activate({ subscriptions: [] });
  return {
    editor,
    doc,
    original,
    top,
    warnings,
    changes,
    hover: (offset) => hoverProvider.provideHover(doc, doc.positionAt(offset)),
    close: () => {
      doc.isClosed = true;
      vscode.workspace.textDocuments = [];
      for (const listener of closed) listener(doc);
    },
    run: async (name, args) => {
      await commands.get(`markdownReview.${name}`)(args);
      await new Promise(setImmediate);
    },
  };
}

for (const selection of [false, true]) {
  for (const viaMenu of [false, true]) {
    test(`adding a ${selection ? "highlighted" : "caret"} comment ${viaMenu ? "through Ctrl+Alt+J" : "directly"} preserves the viewport`, async () => {
      const h = host({ selection });
      await h.run(
        viaMenu
          ? "showActions"
          : selection
            ? "highlightAndComment"
            : "addComment",
      );
      assert.deepEqual(h.editor.visibleRanges[0].start, h.top);
      const added = reviews(h.doc.getText());
      assert.equal(added.length, 1);
      assert.equal(added[0].comment.note, "Review note\nsecond line");
      assert.equal(h.warnings.length, 0);
      assert.equal(
        h.changes.size,
        1,
        "Temporary viewport listener is disposed",
      );
    });
  }
}

for (const cancel of ["menu", "note"]) {
  test(`canceling the ${cancel} preserves source, selection and viewport`, async () => {
    const h = host({ cancel });
    const selected = h.editor.selection;
    await h.run("showActions");
    assert.equal(h.doc.getText(), h.original);
    assert.equal(h.editor.selection, selected);
    assert.deepEqual(h.editor.visibleRanges[0].start, h.top);
    assert.equal(h.warnings.length, 0);
    assert.equal(h.changes.size, 1);
  });
}

test("a changed document rejects the comment and keeps the same content at the top", async () => {
  const h = host({ mutate: true });
  await h.run("showActions");
  assert.equal(h.doc.getText(), "External change\n" + h.original);
  assert.equal(h.editor.visibleRanges[0].start.line, h.top.line + 1);
  assert.equal(h.warnings.length, 1);
  assert.match(h.warnings[0], /Document changed/);
  assert.equal(h.changes.size, 1);
});

test("the action menu preserves a top position inside a wrapped source line", async () => {
  const h = host({ topCharacter: 13 });
  await h.run("showActions");
  assert.deepEqual(h.editor.visibleRanges[0].start, h.top);
  assert.equal(h.warnings.length, 0);
});

// Model both decoding steps in VS Code's command-link path: URI.parse first
// decodes the query; CommandOpener then tries decodeURIComponent before JSON.
// Confirmed in the locally installed VS Code 1.148.0 bundle and upstream:
// https://github.com/microsoft/vscode/blob/main/src/vs/editor/browser/services/openerService.ts
function hoverArgument(h, action) {
  const value = h.hover(h.doc.getText().indexOf("<mark") + 2).contents[0].value;
  const match = new RegExp(
    `command:markdownReview\\.${action}\\?([^\\s)]+)`,
  ).exec(value);
  assert.ok(match);
  const query = decodeURIComponent(match[1]);
  let args;
  try {
    args = JSON.parse(decodeURIComponent(query));
  } catch {
    args = JSON.parse(query);
  }
  return args[0];
}
const hoverFixture =
  '<mark data-rmh2="1234abcd">words</mark><span data-rmh2="1234abcd"> [RMH: note]</span>';
for (const documentUri of [
  "file:///c%3A/reviews/note.md",
  "file:///c%3A/review%20notes/%E6%96%87%23%2520.md",
  "file:///home/review%20notes/note.md",
  "vscode-remote://wsl%2Bubuntu/home/review%20notes/note.md",
]) {
  for (const action of ["removeBoth", "removeComment", "removeHighlight"]) {
    test(`hover ${action} survives command-link decoding for ${documentUri}`, async () => {
      const h = host({
        documentUri,
        initialText: "Before " + hoverFixture + " after",
      });
      const args = hoverArgument(h, action);
      // The active caret is unrelated to the hovered review.
      h.editor.selection = {
        start: h.doc.positionAt(0),
        end: h.doc.positionAt(0),
      };
      await h.run(action, args);
      assert.equal(h.warnings.length, 0, h.warnings.join("\n"));
      const expected =
        action === "removeBoth"
          ? "words"
          : action === "removeComment"
            ? '<mark data-rmh2="1234abcd">words</mark>'
            : 'words<span data-rmh2="1234abcd"> [RMH: note]</span>';
      assert.equal(h.doc.getText(), "Before " + expected + " after");
    });
  }
}
test("hover Edit uses the same decoded target and preserves the annotation ID", async () => {
  const h = host({
    documentUri: "file:///c%3A/notes.md",
    initialText: hoverFixture,
  });
  await h.run("editComment", hoverArgument(h, "editComment"));
  assert.equal(h.warnings.length, 0, h.warnings.join("\n"));
  const review = reviews(h.doc.getText())[0];
  assert.equal(review.comment.note, "Review note\nsecond line");
  assert.equal(review.comment.id, "1234abcd");
});

test("hover links carry only a token; supplied URI cannot redirect the action", async () => {
  const h = host({
    documentUri: "file:///c%3A/notes.md",
    initialText: hoverFixture,
  });
  const args = hoverArgument(h, "removeBoth");
  assert.deepEqual(Object.keys(args), ["hoverToken"]);
  await h.run("removeBoth", { ...args, uri: "file:///wrong.md" });
  assert.equal(h.warnings.length, 0);
  assert.equal(h.doc.getText(), "words");
});

test("expired and malformed hover tokens never fall back to the current caret", async () => {
  for (const hoverToken of ["missing", "", null, 42]) {
    const h = host({ initialText: hoverFixture });
    h.editor.selection = {
      start: h.doc.positionAt(3),
      end: h.doc.positionAt(3),
    };
    await h.run("removeBoth", { hoverToken });
    assert.equal(h.doc.getText(), hoverFixture);
    assert.equal(h.warnings.length, 1);
    assert.match(h.warnings[0], /hover expired/);
  }
});

test("closed document retires a token and leaves source intact", async () => {
  const h = host({ initialText: hoverFixture });
  const args = hoverArgument(h, "removeBoth");
  h.close();
  await h.run("removeBoth", args);
  assert.equal(h.doc.getText(), hoverFixture);
  assert.equal(h.warnings.length, 1);
});

test("decoded hover token follows outside edits but rejects changes to the review", async () => {
  for (const overlaps of [false, true]) {
    const h = host({
      documentUri: "file:///c%3A/notes.md",
      initialText: "Before " + hoverFixture,
    });
    const args = hoverArgument(h, "removeBoth");
    const offset = overlaps ? h.doc.getText().indexOf("words") : 0;
    const pos = h.doc.positionAt(offset);
    await h.editor.edit((b) => b.replace({ start: pos, end: pos }, "new "));
    const before = h.doc.getText();
    await h.run("removeBoth", args);
    assert.equal(h.doc.getText(), overlaps ? before : "new Before words");
    assert.equal(h.warnings.length, overlaps ? 1 : 0);
  }
});
