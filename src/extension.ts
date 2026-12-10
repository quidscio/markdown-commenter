import * as v from "vscode";
import { randomUUID } from "node:crypto";
import { join, posix } from "node:path";
import { platform } from "node:process";
import { actionsForSelection } from "./actions";
import { AnalysisQueue, Superseded } from "./analysisQueue";
import { preserveViewport } from "./viewport";
import { HoverTargets } from "./hoverTargets";
import {
  validateAnalyzedSelection,
  wrap,
  comment,
  removal,
  Review,
  encode,
  convertReviews,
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
declare const MARKDOWN_REVIEW_BUILD_DATE: string;
function localTimestamp(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}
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
  output.appendLine(
    `${localTimestamp(new Date())} == Startup Markdown Review ${ctx.extension.packageJSON.version} build=${MARKDOWN_REVIEW_BUILD_DATE} vscode=${v.version} host=${v.env.remoteName || platform}`,
  );
  const marks = v.window.createTextEditorDecorationType({
    backgroundColor: new v.ThemeColor("editor.findMatchHighlightBackground"),
    border: "1px solid",
    borderColor: new v.ThemeColor("editor.findMatchHighlightBorder"),
  });
  const notes = v.window.createTextEditorDecorationType({
    color: new v.ThemeColor("editorWarning.foreground"),
    after: { contentText: " 💬" },
  });
  const hoverTargets = new HoverTargets();
  const analysis = new AnalysisQueue(
    join(__dirname, "parseWorker.js"),
    (job, mode, result, ms, stale) => {
      if (
        !(result instanceof Error) &&
        !v.workspace
          .getConfiguration("markdownReview", job.doc.uri)
          .get("debug", false)
      )
        return;
      const label = `file=${JSON.stringify(posix.basename(job.doc.uri.path))} version=${job.version} trigger=${job.trigger}`;
      const timestamp = localTimestamp(new Date(job.startedAt));
      if (result instanceof Error)
        output.appendLine(
          `${timestamp} ** Parse ${label} mode=${mode} failed=${JSON.stringify(result.message)}`,
        );
      else
        output.appendLine(
          `${timestamp} __ Parse ${label} annotations=${result.items.length} parseMs=${ms.toFixed(1)} mode=${mode} outcome=${stale ? "superseded" : "current"}`,
        );
    },
  );
  const timers = new Map<v.TextDocument, ReturnType<typeof setTimeout>>();
  function cancelTimer(d: v.TextDocument) {
    clearTimeout(timers.get(d));
    timers.delete(d);
  }
  const range = (d: v.TextDocument, a: number, b: number) =>
    new v.Range(d.positionAt(a), d.positionAt(b));
  const paint = (d: v.TextDocument, rs: Review[]) => {
    for (const e of v.window.visibleTextEditors) {
      if (e.document !== d) continue;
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
  function refreshDocument(d: v.TextDocument, trigger: string) {
    cancelTimer(d);
    if (!v.window.visibleTextEditors.some((e) => e.document === d)) return;
    if (!enabled(d)) {
      analysis.invalidate(d, true);
      paint(d, []);
      return;
    }
    const update = () => {
      timers.delete(d);
      if (
        d.isClosed ||
        !v.window.visibleTextEditors.some((e) => e.document === d)
      )
        return;
      const version = d.version;
      void analysis.request(d, trigger).then(
        (result) => {
          if (!d.isClosed && d.version === version && enabled(d))
            paint(d, result.items);
        },
        () => {
          /* Superseded requests have no result to paint. Failures are logged by the queue. */
        },
      );
    };
    if (trigger === "document-change") timers.set(d, setTimeout(update, 180));
    else update();
  }
  function refresh(trigger: string) {
    for (const d of new Set(v.window.visibleTextEditors.map((e) => e.document)))
      refreshDocument(d, trigger);
  }
  ctx.subscriptions.push(
    marks,
    notes,
    {
      dispose() {
        for (const timer of timers.values()) clearTimeout(timer);
        timers.clear();
        analysis.dispose();
      },
    },
    v.workspace.onDidChangeTextDocument((event) => {
      if (!event.contentChanges.length) return;
      hoverTargets.change(
        event.document.uri.toString(),
        event.document.version,
        event.contentChanges,
      );
      analysis.invalidate(event.document);
      refreshDocument(event.document, "document-change");
    }),
    v.window.onDidChangeVisibleTextEditors(() => refresh("visible-editors")),
    v.workspace.onDidChangeConfiguration(() => refresh("configuration")),
    v.workspace.onDidCloseTextDocument((d) => {
      cancelTimer(d);
      analysis.invalidate(d, true);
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
          const hoverVersion = d.version;
          const indexed = await analysis.request(d, name);
          if (
            d.version !== hoverVersion ||
            d.isClosed ||
            !enabled(d) ||
            v.window.activeTextEditor !== e
          )
            throw new Superseded();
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
            !indexed.items.some(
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
        version = d.version;
      const captured = editor.selection;
      const needsSelection = [
        "showActions",
        "addComment",
        "highlightSelection",
        "highlightAndComment",
      ].includes(name);
      const indexed = await analysis.request(d, name, needsSelection);
      if (d.isClosed || d.version !== version || !enabled(d))
        throw new Superseded();
      if (
        v.window.activeTextEditor !== editor ||
        !editor.selection.start.isEqual(captured.start) ||
        !editor.selection.end.isEqual(captured.end)
      )
        throw Error("Selection changed; retry the review action.");
      const text = d.getText();
      if (name === "showActions") {
        if (editor.selections.length !== 1)
          throw Error("Use a single caret or selection.");
        const selection = editor.selection;
        const top = editor.visibleRanges[0]?.start;
        const items = actionsForSelection(
          indexed,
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
        const list = indexed.items.filter(
          (r) => !r.highlight?.legacy || r.comment,
        );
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
            const conversion = convertReviews(text, indexed.items);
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
            validateAnalyzedSelection(indexed, a, b);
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
            const matches = indexed.items.filter(
              (r) => a >= r.start && a < r.end,
            );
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
      async provideHover(d, p, token) {
        if (!enabled(d)) return;
        const version = d.version;
        const indexed = await analysis
          .request(d, "hover")
          .catch(() => undefined);
        if (
          !indexed ||
          token?.isCancellationRequested ||
          d.isClosed ||
          d.version !== version ||
          !enabled(d)
        )
          return;
        const offset = d.offsetAt(p);
        const r = indexed.items.find(
          (r) => offset >= r.start && offset < r.end,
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
  refresh("activation");
}
