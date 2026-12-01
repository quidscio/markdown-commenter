import * as v from "vscode";

async function scrollToAnchor(editor: v.TextEditor, anchor: v.Position) {
  // revealRange(AtTop) adds cursor/sticky-scroll context above the target.
  // Scroll by source lines instead, without moving or revealing the caret.
  const scroll = (
    to: "up" | "down",
    by: "line" | "wrappedLine",
    value: number,
  ) =>
    v.commands.executeCommand("editorScroll", {
      to,
      by,
      value,
      revealCursor: false,
    });
  const waitForView = async (
    action: () => Thenable<unknown>,
    arrived: () => boolean,
  ) => {
    let finish!: () => void;
    const changed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const listener = v.window.onDidChangeTextEditorVisibleRanges((event) => {
      if (event.textEditor === editor && arrived()) finish();
    });
    // No event is emitted when scrolling hits a boundary or the view is unchanged.
    const timeout = setTimeout(finish, 250);
    try {
      await action();
      await changed;
    } finally {
      clearTimeout(timeout);
      listener.dispose();
    }
  };
  await scroll("up", "line", editor.document.lineCount);
  await waitForView(
    () => scroll("down", "line", anchor.line),
    () => editor.visibleRanges[0]?.start.line === anchor.line,
  );
  // A wrapped line can start partway through a source line. Advance by visual
  // rows until the original row (or the nearest row after a reflow) is reached.
  let current = editor.visibleRanges[0]?.start;
  while (
    current?.line === anchor.line &&
    current.character < anchor.character
  ) {
    const previous = current;
    await waitForView(
      () => scroll("down", "wrappedLine", 1),
      () => !editor.visibleRanges[0]?.start.isEqual(previous),
    );
    current = editor.visibleRanges[0]?.start;
    if (current?.isEqual(previous)) break;
  }
}

// Keep the top visible source position across quick picks, pane layout changes
// and editor refocusing. Track edits so content inserted above it does not move
// the user's place in the document.
export async function preserveViewport<T>(
  editor: v.TextEditor,
  action: () => Promise<T>,
  top = editor.visibleRanges[0]?.start,
): Promise<T> {
  const document = editor.document;
  const viewColumn = editor.viewColumn;
  let offset = top ? document.offsetAt(top) : undefined;
  const listener = v.workspace.onDidChangeTextDocument((event) => {
    if (event.document !== document || offset === undefined) return;
    for (const change of [...event.contentChanges].sort(
      (a, b) => b.rangeOffset - a.rangeOffset,
    )) {
      if (change.rangeOffset + change.rangeLength <= offset) {
        offset += change.text.length - change.rangeLength;
      } else if (change.rangeOffset < offset) {
        offset = change.rangeOffset;
      }
    }
  });
  try {
    return await action();
  } finally {
    listener.dispose();
    if (!document.isClosed) {
      const restored = await v.window.showTextDocument(document, {
        viewColumn,
        preserveFocus: false,
        selection: editor.selection,
      });
      if (offset !== undefined) {
        const anchor = document.positionAt(offset);
        await scrollToAnchor(restored, anchor);
      }
    }
  }
}
