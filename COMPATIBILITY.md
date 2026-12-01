# Compatibility report — 2026-11-29

## 0.1.5 hover URI transport repair - 2026-12-01

Version 0.1.4 still embedded the document URI in the hover command JSON. The
installed VS Code 1.148.0 code parses the command URI and then attempts another
decode of its query before parsing JSON. Thus a document URI such as
`file:///c%3A/reviews/note.md` can arrive as `file:///c:/reviews/note.md`.
Our exact string comparison then reported an open document as closed. This also
explains a source of the earlier, less specific "Document changed" error; the
unrelated-edit defect fixed in 0.1.4 was real but did not cover this transport path.

Provenance: inspected the locally installed `workbench.desktop.main.js` command
opener and `extensionHostProcess.js` URI parser/converter, and compared the
[upstream command opener](https://github.com/microsoft/vscode/blob/main/src/vs/editor/browser/services/openerService.ts)
and [Markdown conversion](https://github.com/microsoft/vscode/blob/main/src/vs/workbench/api/common/extHostTypeConverters.ts).
The upstream links are moving references; the local inspection was on 2026-12-01.
The previous integration helper decoded raw JSON once and used untitled documents,
so it bypassed the failing path. Thirteen new headless command-flow cases failed
against 0.1.4 with the reported closed-document message.

The fix sends only the existing opaque token and resolves its document URI inside
the extension. It retains occurrence tracking, source/range validation, and expiry.
Unknown or malformed tokens cannot fall back to the caret. No document migration
or annotation-format change is required.

Validation for 0.1.5 is headless only at the user's request. The 45 unit/command
tests pass, including 17 new command-flow cases for decoding, all hover actions,
escaped Windows/POSIX/remote URI strings, token-only transport, malformed/closed
targets and outside/overlapping edits. These URI shapes are simulated inputs, not
Linux or WSL qualification. The two renderer tests, VSIX inspection and packaged
command-flow results are recorded in `evidence/validation-0.1.5.json` and
`evidence/packaged-headless.json`. The integration helper now models URI parsing
and command-opener decoding and includes a real file with escaped filename
characters, but that expanded editor integration has not been run.

No VS Code process, UI automation, installation or window reload is used for this
headless validation. Real editor/UI checks for 0.1.5 and the existing Linux, WSL
and minimum-version gates remain incomplete. `evidence/0.1.4/` preserves the prior
reports; the top-level installation and editor integration reports still describe
the earlier release and are not 0.1.5 validation.

## 0.1.4 hover action repair - 2026-12-01

The previous hover link captured the whole document version. A Windows VS Code
1.148.0 regression test reproduced Remove Both failing after unrelated edits,
while the caret action used the current document. The test failed against the
0.1.3 implementation with the original annotation still present. This reproduces
a concrete cause of the reported discrepancy; the user's exact edit sequence
was not captured.

Hover links now use bounded in-memory occurrence tokens and track UTF-16 offsets
through document change events. Overlapping edits retire the token, including
replacement with identical text. Resolution checks both the exact source and the
currently parsed review boundaries, so code fencing and changed pairing cannot
redirect removal. Closing a document clears its tokens; only the newest 256 hovers
are retained. No annotation format or user document migration is involved.

All 28 unit/command tests pass. Six new tests cover outside/boundary edits,
Unicode offsets, duplicate source, overlaps, missed changes, document identity,
closure and eviction. Windows source integration executes actual command URI
arguments from the hover provider for v1, v2 and legacy reviews after outside
edits, and checks caret parity and one-step undo. It also covers editor switches,
copied occurrences, changed/deleted reviews, and newly code-fenced source.
Existing conversion and wrapped/unwrapped viewport checks pass. Packaged-code
and installation results are recorded under evidence; 0.1.3 evidence is retained
under `evidence/0.1.3/`. API execution does not claim a physical hover-link click
test in the normal user window. Linux, WSL and minimum-version checks remain open.

## 0.1.3 viewport preservation - 2026-11-30

The action menu and annotation commands now restore the top visible source
position after refocusing the editor or closing the side-pane note input.
The prior flow restored the selection but did not restore the viewport.
VS Code's `revealRange(AtTop)` also reserves cursor/sticky-scroll context above
its target; a Windows integration check exposed a five-line offset with the
default configuration. Restoration therefore uses `editorScroll` without
revealing or moving the caret, then advances through wrapped rows if necessary.

All 22 command/unit tests and both rendering tests pass. Eight new command-flow
tests exercise direct and action-menu comments, caret and selected-text input,
menu/note cancellation, asynchronous visibility updates, wrapped source positions,
and rejection of a concurrent document change. These use a simulated VS Code host;
they do not constitute a visible webview gesture test. The seven initial viewport
regressions failed against the previous bundle before the fix.

Windows VS Code 1.148.0 source integration passes the existing activation,
annotation, undo/redo and conversion checks plus restoration of the first visible
source row in long documents with word wrap off and on. Test documents and settings
use disposable profiles. Restoration preserves the source row; sub-row pixel
offsets and horizontal scroll positions are not exposed by the public API and
are not claimed as preserved. If editing changes wrapping at the anchor, the
nearest subsequent visual row is used. Earlier evidence is retained under
`evidence/0.1.2/`. Linux, WSL and minimum-version coverage remain incomplete.

## 0.1.2 compact format update

Fourteen unit tests and two Markdown-it rendering tests pass. New coverage includes
compact serialization, readable punctuation, author delimiters, literal entities,
autolink-looking note text, copied IDs, exact prose/CRLF preservation, standalone
components, repeated conversion, and excluded legacy/code/future markup.
Windows VS Code 1.148.0 integration passes file-wide version 1 conversion,
exact single-step undo/redo, dirty-buffer preservation, and unchanged legacy snippets,
alongside the existing command/removal/keybinding checks. Packaged and installed
results are recorded under evidence. Prior platform and visual coverage limits
remain; this release is a user-authorized Windows candidate.

## 0.1.1 interaction update

Ctrl+Alt+J is now a standalone binding for the context-aware action menu. The
second-letter bindings described in the historical 0.1.0 evidence below were
removed. New regression tests cover caret/selection Add choices, valid Edit/Remove
choices, excluded code, and absence of waiting chords. Windows packaged API checks
are rerun for this version; current version and bundle evidence are recorded in
`evidence/installation.json`. The prior platform limitations still apply.

## Historical 0.1.0 evidence

Release status: Windows candidate. The user explicitly authorized installing this
candidate while the complete specification's cross-platform release gates remain
open. This is not a claim that the full release matrix is complete.
No Linux desktop, Windows-to-WSL remote-window, or minimum VS Code 1.143.0 editor
verification has yet been completed. Do not interpret Windows results as those
platforms passing. Full hover/edit lifecycle, light/high-contrast themes and all
shortcut actions remain unverified. No previous release exists for a downgrade test.

Windows visible UI checks on a disposable file passed context-menu discovery,
Highlight and Comment, selected-phrase preservation, literal note input, Apply,
source decorations, and built-in dark preview. A menu argument regression found
in this check was fixed and added to the API integration tests. Final bindings
use Ctrl+Alt+J followed by A/H/C/E/D/U/B/L. Ctrl+Alt+R conflicted with the built-in
screen-reader toggle. Ctrl+Alt+J passes the installed editor's default-keybinding
audit; the installed PowerShell extension's matching key is scoped to PowerShell,
which does not overlap these Markdown bindings. Final normal-profile gesture and
installation outcomes are recorded under evidence separately.

Measured environment: Windows, Node 22.14.0, npm 10.9.2, VS Code 1.148.0.
`npm test`: seven passing test groups covering exact LF/CRLF/Unicode round trips,
comment encoding, independent removal, duplicate pairs, code exclusions,
selection boundaries, tables, legacy notes, and malformed/unknown formats.
`npm run test:gate`: one passing Markdown-it renderer test for inline paragraphs,
lists, table columns and literal note content. This is a renderer proof, not
built-in preview visual verification or extension coexistence sign-off.
`npm run test:integration`: real Windows Extension Development Host passed
activation, eight commands, highlighting, undo/redo, removal and dirty-buffer
preservation, context-menu URI arguments, owned/legacy independent removal with
undo/redo, and the default-keybinding audit. See evidence/integration.json for the
actual host and source path. Packaged-code smoke checks passed in an isolated
installation; `test:installed` reruns those checks on the final artifact.

## Acceptance coverage

| Brief check | Evidence / remaining work |
| --- | --- |
| 1 | Unit serialization, highlight integration, and actual context-menu combined note UI pass |
| 2 | Standalone storage/removal unit coverage; note UI pending |
| 3 | Independent removal and exact restoration pass in unit checks |
| 4 | Highlight undo/redo integration passes; other actions need editor coverage |
| 5 | Version/cancel guards implemented; asynchronous UI tests pending |
| 6 | Duplicate occurrence isolation unit check passes |
| 7 | Unicode, CRLF, formatting, escaping, multiline and table unit checks pass |
| 8 | Fenced/inline/indented code and HTML comment exclusions pass |
| 9 | Legacy parsing/removal and unsupported selection checks pass |
| 10 | File-based storage implemented; full restart lifecycle pending |
| 11 | Renderer proof and built-in dark paragraph preview pass; remaining theme/layout inspection pending |
| 12 | Windows 1.148.0 API checks pass; Linux/WSL/minimum-version UI pending |
| 13 | Runtime source uses no network API or external executable; runtime observation pending |
| 14 | Guards implemented; complete editor failure-state coverage pending |
| 15 | Entity, duplicate and unknown-version unit checks pass; author/UI coverage pending |
| 16 | Commands/menu/bindings contributed; actual gestures/coexistence pending |
| 17 | Package lifecycle checks tracked separately; normal-window lifecycle pending |

Final artifact inspection and installed-code smoke results are stored separately
under evidence to avoid changing an artifact merely to embed its own checksum.
The installed test runner uses a separate empty observer development extension
to enable VS Code's API test runner; the production extension is loaded from
the extracted VSIX in an isolated extension directory. This verifies packaged
code, but does not replace normal-window CLI installation and actual UI tests.
