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
  let text = Array.from(
    { length: 240 },
    (_, i) => `Paragraph ${i} with phrase.\n`,
  ).join("\n");
  const original = text;
  const doc = {
    uri: { scheme: "file", toString: () => "file:///viewport.md" },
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
    ThemeColor: class {},
    TextEditorRevealType: { AtTop: 3 },
    ViewColumn: { Beside: -2 },
    window,
    workspace: {
      isTrusted: true,
      textDocuments: [doc],
      getConfiguration: () => ({ get: (_, fallback) => fallback }),
      onDidChangeConfiguration: () => disposable,
      onDidCloseTextDocument: () => disposable,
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
    languages: { registerHoverProvider: () => disposable },
    env: {},
  };
  const module = { exports: {} };
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../out/extension"), "utf8"),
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
    run: async (name) => {
      await commands.get(`markdownReview.${name}`)();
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
