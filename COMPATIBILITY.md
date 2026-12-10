# Compatibility report — 2026-11-29

## 0.1.9 background parsing with a saved comment - 2026-12-10

In the reported 0.1.8 session, each document version from 2 through 28
triggered a synchronous parse after the first comment appeared. The times
ranged from 1,456.9 to 2,807.1 ms. Version 0.1.9 runs the full parser on a
worker thread. Typing schedules a refresh after 180 ms of quiet. Later edits
replace queued versions and invalidate results for a document that has changed.

An isolated Windows VS Code 1.150.0 extension host on an Intel Core
i9-13900H ran Markdown All in One 3.6.3 and each packaged Markdown Review
version in turn. Each trial used an in-memory copy of the same 1,157,872-byte
saved Markdown file with one real comment, plus prose and four numbered items
for the Enter commands. The harness timed the real
`markdown.extension.onEnterKey` command from invocation to return, observed
document versions and parse completions, and checked the final list numbering.

| Command | 0.1.8 time (ms) | 0.1.9 time (ms) | Full parses, 0.1.8 to 0.1.9 |
| --- | ---: | ---: | ---: |
| One prose Enter | 1,579.8 | 325.6 | 1 to 1 |
| Three consecutive prose Enters | 3,591.3 | 84.7 | 3 to 1 |
| One Enter in a numbered list | 5,110.8 | 70.1 | 4 to 1 |

The numbered-list command still made four edits. Only the final version ran
through the worker. Background parse times in these trials ranged from 999.2
to 1,071.1 ms. In a separate 0.1.9 trial, ten more Enter commands started
while version 2 was parsing and returned in 833.1 ms total. Individual command
times ranged from 25.5 to 219.2 ms. The worker finished version 2 in 1,140.5
ms, discarded it as superseded, and processed the latest version (12) in
1,119.7 ms. Intermediate versions never entered the parser.

These are single trials per scenario on this Windows machine. Physical
keypress-to-paint latency, different operating systems and performance with
many comments were outside the measurement. The raw timings, fixture SHA-256
and integration checks are in `evidence/validation-0.1.9.json`.

In the user's 09:16:53 to 09:17:31 local session on the same date, VS Code
1.150.0 on Windows opened `readme_rmh_v4_1.md` with one comment. The
supplied log shows 11 document-change parses as the document advanced from
version 1 to 36. All ran in the worker. Eight snapshots became superseded
while typing continued. Versions 29, 30 and 36 finished current, each with
one annotation. The longest edit-triggered parse took 2,405.8 ms in the
worker. The user reported responsive editing. The timing field measures
parser duration.

## 0.1.8 missing Add actions in ordinary prose - 2026-12-10

The 0.1.7 action menu returned only Find Reviews for a four-character selection
on line 23,194 of a 1,157,755-byte Markdown document. The reproduction used the
saved file in memory and substituted the five lines of test text visible in the
user's unsaved editor. The Markdown parser classified the selection as text in a
paragraph. Parsing the entire source as HTML introduced 75 apparent enclosing
elements at that selection. They included an angle-bracket link at line 663,
inline code examples, and unclosed `<case-id>` placeholders in path examples.

Version 0.1.8 lets only Markdown HTML tokens introduce HTML tags and bounds
unclosed inline elements to their Markdown block. The same rules govern review
lookup and selection validation. Tests cover the selected-word and caret menus,
full removal back to the original text, and protection inside genuine HTML,
including a block spanning several paragraphs and a closing-tag example in
inline code.

## Repeated lookups from one Enter command - 2026-12-10

An isolated Windows VS Code 1.150.0 window ran Markdown Review 0.1.6 and
Markdown All in One 3.6.3 with default ordered-list renumbering. A disposable
Markdown editor contained the 1,157,755-byte file used below, with one compact
review, a prose line and four numbered items prepended. The test invoked the
installed `markdown.extension.onEnterKey` command. An independent listener
recorded document versions and content-change counts. The production Output
channel supplied the lookup times. Each changed version had one content change
and one lookup with one annotation.

| Command | Document versions after edits | Lookup times (ms) | Command time (ms) |
| --- | --- | --- | ---: |
| One Enter in prose | 2 | 1050.6 | 1142.0 |
| Three sequential Enters in prose | 3, 4, 5 | 1050.9, 1013.2, 1041.4 | 3285.9 |
| One Enter after the first of four ordered items | 6, 7, 8, 9 | 1102.0, 1018.9, 971.7, 1080.5 | 5119.1 |

The ordered-list case inserted a new second item and renumbered the three
following items in separate edits. The test verified the final list text.
These are command invocations in a real extension host on the Core i9-13900H.
Physical keyboard dispatch, display latency and the user's exact edit sequence
were outside this test. The original session recorded 84 lookups over one second
each, totaling 138.65 seconds across the log. Those lines did not record edit
versions, trigger or wall time, so their grouping by keypress is unknown.

## 0.1.6 typing performance in large Markdown files - 2026-12-10

In VS Code 1.150.0 on Windows, the user recorded 34 calls with zero annotations
on 0.1.5. The Markdown Review Output channel reported a median of 1,556.0 ms
and a range of 1,443.9 to 3,363.5 ms. Turning off `markdownReview.enabled`
restored normal typing responsiveness in the affected editor.

Version 0.1.6 checks for a possible opening `mark` or `span` tag before
parsing. On the same Core i9-13900H under Windows and Node.js 22.14.0, the
installed 0.1.5 and built 0.1.6 annotation lookup functions ran on the same
saved document (1,157,746 bytes, SHA-256
`04d0f589b3706d0b23e5cff7dca3047bdef2e871930ae052cf27c055b2c1dfc9`).
The benchmark used the document as saved, then with one, two and three newlines
appended in memory. All calls returned zero annotations.

| Extra newlines | 0.1.5 lookup (ms) | 0.1.6 lookup (ms) |
| ---: | ---: | ---: |
| 0 | 2035.666 | 0.733 |
| 1 | 1976.771 | 0.685 |
| 2 | 1928.740 | 0.630 |
| 3 | 1944.041 | 0.616 |

These timings cover annotation lookup alone. Files with possible review tags,
including literal examples inside Markdown code blocks, still use both full
parsers.

After the 0.1.6 install at 08:22:07, the open VS Code 1.150.0 window kept
logging second-long lookups until its extension host restarted at 08:24:10.
The 21 slow samples reported after installation match the old host's Output
log. The new host's first 23 samples returned zero annotations in 0.6 to
1.2 ms (median 0.7 ms). These are live extension timings. The Output channel
records neither the document path nor end-to-end keystroke latency. The two
Markdown Review logs are under the 20261210T080006 session in
`window1/exthost/output_logging_20261210T080009` and
`window1/exthost/output_logging_20261210T082410`.

### Typing elsewhere in a file containing review comments

The installed 0.1.6 bundle's annotation lookup was timed on in-memory copies
of the 1,157,755-byte saved file (SHA-256
`58fb0439332bdd0267e0e0d7905069ff8a0039538ba9e5b9fd9adff6dac5e2b8`).
All copies had the same ten additional paragraphs at the top. Zero, one, or
ten paragraphs received a standalone comment from the extension's compact
comment writer. Each pass added a newline at the far end of the document.
Five passes per case ran in interleaved order on Windows, Node.js 22.14.0,
Core i9-13900H. Each lookup returned the expected number of comments.

| Review comments | Median lookup (ms) | Range (ms) |
| ---: | ---: | ---: |
| 0 | 0.624 | 0.562-0.694 |
| 1 | 1977.563 | 1942.528-2127.927 |
| 10 | 1977.686 | 1943.639-1995.411 |

One comment triggered both full-document parsers on every version tested.
The similar medians for one and ten comments apply to this document and
comment placement. The benchmark timed the installed lookup function outside
the editor, excluding keyboard dispatch and decoration rendering.

### Background parsing experiment

On the same saved file, hardware and Node.js version, a standalone test added
one compact comment before the document and one newline after it. It ran the
installed 0.1.6 parser first on the main thread, twice on a worker, then once
more on the main thread.
The same worker stayed alive for both requests. Each worker request sent the
whole document and returned the parsed review array. All four runs checked
the returned count and comment text.

| Parser location | Request durations (ms) | Longest gap between main-thread timer callbacks in each run (ms) |
| --- | --- | --- |
| Main thread | 2117.9, 1973.8 | 2122.1, 1977.9 |
| Node.js worker thread | 2085.8, 1972.2 | 12.9, 13.5 |

The main thread used a 10 ms timer. It delivered 199 and 188 callbacks during
the worker requests and zero during each synchronous parse. The timings include
the worker message round trip and exclude worker startup. The experiment
measured Node.js scheduling. VS Code document snapshots, decoration updates,
command latency and end-to-end typing require separate editor measurements.

## 0.1.5 typing delay in large Markdown files - 2026-12-10

Editing a visible Markdown document invalidates its version cache. The change
listener immediately refreshes decorations, calling `reviews(d.getText())`
synchronously. This parses the entire document as both Markdown and HTML, even
when it contains no review markup.

On Windows, VS Code's December 10 window log at 08:00:56 attributed 72.4% of
a 53.6 ms extension-host profile to `local.markdown-commenter`. The saved
profile included `refresh`, `reviews` and `parseFragment`. In a separate timing
on the same Core i9-13900H, Node.js 22.14.0 ran the installed 0.1.5 bundle's
`reviews` function on a saved 1,157,740-byte, 23,192-line Markdown file.
Successive calls with zero, one and two extra newlines took 2,090, 2,001 and
2,018 ms. All returned zero annotations. These timings cover the parser alone.
End-to-end keyboard latency and inline suggestion latency were not measured.

For an in-editor check, enable `markdownReview.debug` and inspect `parseMs`
in the Markdown Review Output channel after editing. To bypass the parser,
turn off `markdownReview.enabled` in Workspace settings and retry the same edit.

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
