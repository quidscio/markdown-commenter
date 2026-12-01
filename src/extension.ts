import * as v from "vscode";
import { randomUUID } from "node:crypto";
import { reviewActions } from "./actions";
import { preserveViewport } from "./viewport";
import { HoverTargets } from "./hoverTargets";
import {
  reviews,
  validateSelection,
  wrap,
  comment,
  removal,
  Review,
  encode,
  compactConversion,
} from "./annotations";
const names = [
  "showActions",
  "convertToCompact",
  "addComment",
  "highlightSelection",
  "highlightAndComment",
  "editComment",
  "removeComment",
  "removeHighlight",
  "removeBoth",
  "navigateReviews",
];
function enabled(d: v.TextDocument) {
  return (
    v.workspace.isTrusted &&
    d.languageId === "markdown" &&
    ["file", "untitled", "vscode-remote"].includes(d.uri.scheme) &&
    (!v.env.remoteName || v.env.remoteName === "wsl") &&
    v.workspace.getConfiguration("markdownReview", d.uri).get("enabled", true)
  );
}
export function activate(ctx: v.ExtensionContext) {
  const output = v.window.createOutputChannel("Markdown Review");
  ctx.subscriptions.push(output);
  const marks = v.window.createTextEditorDecorationType({
    backgroundColor: new v.ThemeColor("editor.findMatchHighlightBackground"),
    border: "1px solid",
    borderColor: new v.ThemeColor("editor.findMatchHighlightBorder"),
  });
  const notes = v.window.createTextEditorDecorationType({
    color: new v.ThemeColor("editorWarning.foreground"),
    after: { contentText: " 💬" },
  });
  const cache = new Map<string, { version: number; items: Review[] }>();
  const hoverTargets = new HoverTargets();
  const get = (d: v.TextDocument) => {
    const key = d.uri.toString(),
      old = cache.get(key);
    if (old?.version === d.version) return old.items;
    const started = performance.now();
    const items = reviews(d.getText());
    if (
      v.workspace.getConfiguration("markdownReview", d.uri).get("debug", false)
    ) {
      output.appendLine(
        `VS Code ${v.version}; host=${v.env.remoteName || process.platform}; annotations=${items.length}; parseMs=${(performance.now() - started).toFixed(1)}`,
      );
    }
    cache.set(key, { version: d.version, items });
    return items;
  };
  const range = (d: v.TextDocument, a: number, b: number) =>
    new v.Range(d.positionAt(a), d.positionAt(b));
  const refresh = () => {
    for (const e of v.window.visibleTextEditors) {
      const rs = enabled(e.document) ? get(e.document) : [];
      e.setDecorations(
        marks,
        rs
          .filter((r) => r.highlight && !r.highlight.legacy)
          .map((r) =>
            range(e.document, r.highlight!.innerStart, r.highlight!.innerEnd),
          ),
      );
      e.setDecorations(
        notes,
        rs
          .filter((r) => r.comment)
          .map((r) => range(e.document, r.comment!.start, r.comment!.end)),
      );
    }
  };
  ctx.subscriptions.push(
    marks,
    notes,
    v.workspace.onDidChangeTextDocument((event) => {
      hoverTargets.change(
        event.document.uri.toString(),
        event.document.version,
        event.contentChanges,
      );
      refresh();
    }),
    v.window.onDidChangeVisibleTextEditors(refresh),
    v.workspace.onDidChangeConfiguration(refresh),
    v.workspace.onDidCloseTextDocument((d) => {
      cache.delete(d.uri.toString());
      hoverTargets.close(d.uri.toString());
    }),
  );
  async function input(initial: string): Promise<string | undefined> {
    return new Promise((resolve) => {
      let done = false;
      const panel = v.window.createWebviewPanel(
        "markdownReview.note",
        "Review note",
        v.ViewColumn.Beside,
        { enableScripts: true, localResourceRoots: [] },
      );
      const nonce = randomUUID();
      const finish = (s?: string) => {
        if (!done) {
          done = true;
          resolve(s);
          panel.dispose();
        }
      };
      panel.webview.html = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'"><style>body{color:var(--vscode-foreground);background:var(--vscode-editor-background);font-family:var(--vscode-font-family)}textarea{width:95%;height:200px;color:var(--vscode-input-foreground);background:var(--vscode-input-background)}button{margin:8px;padding:6px}#error{color:var(--vscode-errorForeground)}</style></head><body><label for="note">Review note</label><textarea id="note"></textarea><p id="error"></p><button id="apply">Apply (Ctrl+Enter)</button><button id="cancel">Cancel (Escape)</button><script nonce="${nonce}">const api=acquireVsCodeApi(),note=document.getElementById('note');window.addEventListener('message',e=>{note.value=e.data.text;note.focus()});function apply(){if(!note.value.trim()){document.getElementById('error').textContent='Enter a nonempty note.';return;}api.postMessage({type:'apply',text:note.value})}document.getElementById('apply').onclick=apply;document.getElementById('cancel').onclick=()=>api.postMessage({type:'cancel'});document.addEventListener('keydown',e=>{if(e.key==='Escape')api.postMessage({type:'cancel'});if(e.ctrlKey&&e.key==='Enter')apply()});api.postMessage({type:'ready'});</script></body></html>`;
      panel.webview.onDidReceiveMessage((m) => {
        if (m?.type === "ready")
          void panel.webview.postMessage({ text: initial });
        if (m?.type === "cancel") finish();
        if (m?.type === "apply" && typeof m.text === "string" && m.text.trim())
          finish(m.text);
      });
      panel.onDidDispose(() => finish());
      ctx.subscriptions.push(panel);
    });
  }
  async function run(
    name: string,
    target?: {
      uri?: string;
      version?: number;
      start?: number;
      hoverToken?: string;
    },
    viewportTop?: v.Position,
  ) {
    try {
      let e = v.window.activeTextEditor;
      if (
        target &&
        typeof target === "object" &&
        (Object.prototype.hasOwnProperty.call(target, "hoverToken") ||
          (typeof target.uri === "string" &&
            Number.isInteger(target.version) &&
            Number.isInteger(target.start)))
      ) {
        const isHover = Object.prototype.hasOwnProperty.call(
          target,
          "hoverToken",
        );
        // Keep file URIs out of command links. The command opener can decode
        // percent escapes inside the JSON again, changing the URI's identity.
        const uri = isHover
          ? typeof target.hoverToken === "string"
            ? hoverTargets.documentUri(target.hoverToken)
            : undefined
          : target.uri;
        if (!uri)
          throw Error(
            "This review changed or the hover expired; reopen its hover.",
          );
        const d = v.workspace.textDocuments.find(
          (d) => !d.isClosed && d.uri.toString() === uri,
        );
        if (!d)
          throw Error("The review document was closed; reopen its hover.");
        if (e?.document !== d) e = await v.window.showTextDocument(d);
        let start = target.start!;
        if (isHover) {
          const tracked = hoverTargets.resolve(
            target.hoverToken!,
            uri,
            d.version,
            d.getText(),
          );
          // Reparse as well: an external edit can put unchanged source inside
          // a code fence or attach another component to the review.
          if (
            !tracked ||
            !get(d).some(
              (r) => r.start === tracked.start && r.end === tracked.end,
            )
          )
            throw Error(
              "This review changed or the hover expired; reopen its hover.",
            );
          start = tracked.start;
        } else if (d.version !== target.version)
          throw Error("Document changed; reopen the review action.");
        e.selection = new v.Selection(d.positionAt(start), d.positionAt(start));
      }
      if (!e || !enabled(e.document))
        throw Error(
          "Open an editable Markdown document in a trusted supported workspace.",
        );
      const editor = e,
        d = e.document,
        text = d.getText(),
        version = d.version;
      if (name === "showActions") {
        if (editor.selections.length !== 1)
          throw Error("Use a single caret or selection.");
        const selection = editor.selection;
        const top = editor.visibleRanges[0]?.start;
        const items = reviewActions(
          text,
          d.offsetAt(selection.start),
          d.offsetAt(selection.end),
        );
        const picked = await preserveViewport(editor, async () => {
          const picked = await v.window.showQuickPick(items, {
            title: "Markdown Review",
            placeHolder:
              "Choose an action — type Add, Edit, Remove, Find, or Convert",
            matchOnDescription: true,
          });
          if (!picked) return;
          if (d.isClosed || d.version !== version)
            throw Error("Document changed; press Ctrl+Alt+J again.");
          editor.selection = selection;
          return picked;
        });
        if (!picked) return;
        if (d.isClosed || d.version !== version)
          throw Error("Document changed; press Ctrl+Alt+J again.");
        // The viewport reveal above reaches the UI asynchronously. Carry the
        // original anchor into the action instead of reading stale visibleRanges.
        await run(picked.command, undefined, top);
        return;
      }
      if (name === "navigateReviews") {
        const list = get(d).filter((r) => !r.highlight?.legacy || r.comment);
        if (!list.length) {
          void v.window.showInformationMessage(
            "No supported reviews found in this file. Select plain text and press Ctrl+Alt+J to add a comment.",
          );
          return;
        }
        const pick = await v.window.showQuickPick(
          list.map((r) => ({
            label: `Line ${d.positionAt(r.start).line + 1}: ${r.comment?.note || text.slice(r.highlight!.innerStart, r.highlight!.innerEnd)}`,
            r,
          })),
        );
        if (!pick) return;
        const action = await v.window.showQuickPick([
          "Go to review",
          "Edit Comment",
          "Remove Comment",
          "Remove Highlight",
          "Remove Both",
        ]);
        if (!action) return;
        const t = { uri: d.uri.toString(), version, start: pick.r.start };
        if (action === "Go to review") {
          if (d.version !== version)
            throw Error("Document changed; open the list again.");
          await v.window.showTextDocument(d);
          editor.selection = new v.Selection(
            d.positionAt(pick.r.start),
            d.positionAt(pick.r.start),
          );
          editor.revealRange(editor.selection);
        } else
          await run(
            (
              {
                "Edit Comment": "editComment",
                "Remove Comment": "removeComment",
                "Remove Highlight": "removeHighlight",
                "Remove Both": "removeBoth",
              } as any
            )[action],
            t,
          );
        return;
      }
      if (editor.selections.length !== 1)
        throw Error("Use a single caret or selection.");
      await preserveViewport(
        editor,
        async () => {
          const a = d.offsetAt(editor.selection.start),
            b = d.offsetAt(editor.selection.end);
          let edits: { start: number; end: number; text: string }[] = [];
          if (name === "convertToCompact") {
            const conversion = compactConversion(text);
            if (!conversion.count) {
              void v.window.showInformationMessage(
                "No version 1 reviews to convert. Compact reviews and legacy snippets are unchanged.",
              );
              return;
            }
            edits = conversion.edits;
          } else if (
            [
              "addComment",
              "highlightSelection",
              "highlightAndComment",
            ].includes(name)
          ) {
            if (name === "addComment" && a !== b)
              throw Error("Use Highlight and Comment for a selection.");
            if (name !== "addComment" && a === b)
              throw Error("Select a phrase first.");
            validateSelection(text, a, b);
            const note =
              name === "highlightSelection" ? undefined : await input("");
            if (name !== "highlightSelection" && note === undefined) return;
            const author = v.workspace
              .getConfiguration("markdownReview", d.uri)
              .get("authorLabel", "RMH");
            edits = [
              {
                start: a,
                end: b,
                text: wrap(
                  text.slice(a, b),
                  note,
                  author,
                  name !== "addComment",
                  text,
                ),
              },
            ];
          } else {
            const matches = get(d).filter((r) => a >= r.start && a < r.end);
            if (matches.length !== 1)
              throw Error(
                "No existing review was found at the caret. Press Ctrl+Alt+J to add a comment or choose Find Reviews in This File.",
              );
            const r = matches[0];
            if (r.highlight?.legacy && !r.comment) {
              if (a !== r.highlight.start || b !== r.highlight.end)
                throw Error(
                  "Select the entire legacy mark explicitly before removing it.",
                );
            }
            if (name === "editComment") {
              if (!r.comment) throw Error("This review has no comment.");
              const note = await input(r.comment.note);
              if (note === undefined) return;
              const p = r.comment;
              edits = [
                {
                  start: p.start,
                  end: p.end,
                  text: p.legacy
                    ? "<" +
                      "span style=" +
                      String.fromCharCode(34) +
                      "color: #c06000;" +
                      String.fromCharCode(34) +
                      ">[RMH: " +
                      encode(note.replace(/\r\n?/g, "\n")) +
                      "]</span>"
                    : comment(
                        note,
                        p.author,
                        p.id,
                        p.format as 1 | 2,
                        p.separator,
                      ),
                },
              ];
            } else edits = removal(text, r, name);
            if (!edits.length)
              throw Error("That review component is already absent.");
          }
          if (d.isClosed || d.version !== version || !enabled(d))
            throw Error(
              "Document changed while the action was open; retry the action.",
            );
          const ok = await editor.edit(
            (builder) => {
              for (const edit of edits)
                builder.replace(range(d, edit.start, edit.end), edit.text);
            },
            { undoStopBefore: true, undoStopAfter: true },
          );
          if (!ok)
            throw Error(
              "The document could not be edited. Check whether it is read-only.",
            );
          refresh();
        },
        viewportTop,
      );
    } catch (err) {
      void v.window.showWarningMessage(
        `Markdown Review: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  for (const name of names)
    ctx.subscriptions.push(
      v.commands.registerCommand(`markdownReview.${name}`, (arg) =>
        run(name, arg),
      ),
    );
  ctx.subscriptions.push(
    v.languages.registerHoverProvider("markdown", {
      provideHover(d, p) {
        if (!enabled(d)) return;
        const r = get(d).find(
          (r) => d.offsetAt(p) >= r.start && d.offsetAt(p) < r.end,
        );
        if (!r || (r.highlight?.legacy && !r.comment)) return;
        const md = new v.MarkdownString();
        md.isTrusted = {
          enabledCommands: names.map((n) => `markdownReview.${n}`),
        };
        md.appendText(r.comment?.note || "Highlighted passage");
        const hoverToken = hoverTargets.capture(
          d.uri.toString(),
          d.version,
          r.start,
          r.end,
          d.getText(),
        );
        for (const n of [
          "editComment",
          "removeComment",
          "removeHighlight",
          "removeBoth",
        ])
          md.appendMarkdown(
            ` | [${n.replace(/([A-Z])/g, " $1")}](command:markdownReview.${n}?${encodeURIComponent(JSON.stringify([{ hoverToken }]))})`,
          );
        return new v.Hover(md, range(d, r.start, r.end));
      },
    }),
  );
  refresh();
}
