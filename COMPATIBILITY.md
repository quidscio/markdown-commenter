# Compatibility report — 2026-11-29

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
