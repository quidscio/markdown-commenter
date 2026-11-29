# Markdown review extension: implementation brief

Prepared 2026-11-29 for handoff to an extension developer.

Updated 2026-11-29 with the build, verification, and private VSIX deployment
contract. This document specifies work to perform; it records no implementation
or passing test results.

Interaction amendment, 2026-11-29: user feedback supersedes the default chord
design below. Ctrl+Alt+J alone must open a visible action menu, with Add choices
for plain prose/selections, Edit/Remove choices for recognized annotations, and
Find Reviews navigation. Remove the second-letter default bindings. Preserve
the captured document/selection across the menu and reject stale edits. Individual
commands remain available for user-defined shortcuts.

## Purpose

Create a small VS Code extension for reviewing academic Markdown documents. The
user wants to select a phrase, highlight it, attach an inline review comment, and
later edit or remove the comment and/or highlight without manually editing HTML
tags. Common actions must be available through a direct keyboard shortcut and a
right-click menu, without repeatedly opening the Command Palette.

This document is the implementation and release specification. Requirements are
mandatory unless explicitly marked optional or follow-on. Validate the storage
format in the feasibility gate before building the full interaction layer. This
brief does not itself request implementation, installation, or publication.

## User and environment

- Main editor: desktop VS Code on Windows. Also support desktop VS Code on Linux
  and a Windows VS Code client connected to a WSL workspace. These are required
  release targets; browser-only VS Code, macOS, SSH, and containers are outside
  the initial verified support matrix.
- The user is comfortable editing Markdown but wants minimal typing and setup.
- Documents include academic prose, headings, links, images, editable Markdown
  tables, and existing inline HTML such as `<del>`, `<ins>`, and `<sub>`.
- Review comments should remain inside the Markdown file and travel with Git
  history. A database or sidecar file must not be required to recover comments.
- Primary workflow is the Markdown source editor with the normal Markdown preview.
  Editing comments directly in rendered preview is useful but can follow the MVP.
- No account, AI model, cloud service, telemetry, or runtime network access is
  needed for this feature. Prefer a small, inspectable extension and dependencies.
- Source and installed package should have clear version/provenance information.
  The user rejected recommendations whose maintenance and provenance were weak.

## Current project, reference project, and historical context

The extension project root is
`C:/q/arc/projects/vscode/markdown-commenter`. Create all extension source,
scripts, tests, copied fixtures, documentation, and release artifacts here.
The extension source location is settled and does not need reconfirmation.

The deployment reference is the sibling project
`C:/q/arc/projects/vscode/markdown-link-repair`. Mirror its private, versioned
VSIX packaging, Default-profile installation, installed-version verification,
manual upgrade, and rollback procedure. Read its `README.md`, `package.json`,
`.vscodeignore`, build script, and compatibility report as implementation examples.
Do not modify that project or copy its Windows-only host restrictions, link-provider
logic, historical test results, or installation evidence into this extension.

The former project root, `C:/q/arc/projects/m_pumpModem`, is historical workflow
context and a potential source of copied test passages. It is not the extension
root, a build dependency, or an installation destination. Relevant historical
files, relative to that former root:

| Path                                                                            | Purpose                                                  |
| ------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `.vscode/review-comments.code-snippets`                                         | Two existing review snippets                             |
| `.vscode/settings.json`                                                         | Markdown Tab completion and cross-platform text defaults |
| `terminology-reconciliation-study-markdown/terminology-reconciliation-study.md` | Paper being reviewed; contains user edits                |
| `terminology-reconciliation-study-markdown/images/`                             | The paper's two embedded figure images                   |
| `AGENTS.md`                                                                     | Local-only repository policy                             |

The former project's outer repository is local-only. Its nested `pumpModem/`
repository is independent and excluded. Do not modify either repository as part
of extension development. If reading historical material, follow its applicable
repository instructions. The extension must build and test without access to
that project; maintain self-contained fixtures here.

The historical brief records the paper's baseline as annotated tag
`terminology-study-baseline`, pointing to commit `9c987f6`. This is background,
not a claim that it has been reverified here. Preserve the paper, tags, and user
edits. Test only disposable copies, never the user's paper or unsaved buffers.

Keep this extension local and private. Do not publish, push, or configure a
remote without explicit authorization. No Marketplace publisher registration,
publishing credentials, hosted CI, or cloud service is required.

If asked to commit, use a compact subject, optionally a few brief bullets. Do not
add names, agent attribution, or co-author trailers to commit messages. This
brief does not itself request a commit or installation.

## Historical snippets and current starting state

At this handoff the extension folder contains this brief only; source, tests,
package metadata, build scripts, and a VSIX still need to be created. The
following snippets describe the former paper workspace, not files already
present in this extension project.

The `rmh` snippet inserts:

```html
<span style="color: #c06000;">[RMH: Your comment here]</span>
```

The `rmhh` snippet uses VS Code's `TM_SELECTED_TEXT` variable to insert:

```html
<mark>selected phrase</mark> <span style="color: #c06000;">[RMH: Your comment here]</span>
```

The user successfully invoked the first snippet with `rmh`, Ctrl+Space, and
Enter. Tab expansion was not reliable in their environment. Searching for `rmh`
directly in the Command Palette did not work because a snippet prefix is not a
command. The user finds Ctrl+Shift+P inconvenient for repeated review actions.

Snippets have no lifecycle management: removing comments or highlights requires
deleting tags by hand. That is the immediate problem this extension must solve.
Do not remove the existing snippets or convert existing notes automatically.

## Required user actions

Use the command title prefix `Markdown Review` and IDs specified below.
`RMH` should be the default configurable author label, not a hard-coded identity.

| Action                | Expected behavior                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------- |
| Add comment           | At the caret, request comment text and insert a visible inline note. Cancel makes no change. |
| Highlight selection   | Preserve selected text exactly and apply a persistent highlight.                             |
| Highlight and comment | Capture the selection, request a note, and apply both in one undoable operation.             |
| Edit comment          | Open the existing note for editing without replacing the associated prose.                   |
| Remove comment        | Remove only the note; keep any associated highlight and all original wording.                |
| Remove highlight      | Remove only the highlight wrapper; keep the words and any associated note.                   |
| Remove both           | Remove the note and highlight wrapper while retaining the original passage.                  |
| Navigate reviews      | Provide a lightweight list of annotations in the current file with navigation and actions.   |

The selection must survive opening an input box or menu. Invoking a removal
action with the caret inside the highlighted text, inside its note, or on the
annotation's UI affordance should identify the same annotation. If selection or
caret context is ambiguous, present a choice or a clear explanation; do not guess.

Highlight-only commands require a nonempty selection. Standalone comments must
remain editable/removable after their highlight has been removed. Multiple notes
with identical wording must still be individually addressable.

Both highlight commands require a nonempty selection. Add Comment requires a
collapsed caret; explain that Highlight and Comment handles a selected passage.
MVP mutation commands require exactly one editor selection; reject multiple
cursors/selections without changing any text. Empty or whitespace-only notes are
invalid; keep the note editor open with an explanation. An empty edit must not
silently remove a note. Removing an already absent component is a no-op with an
actionable message. Remove Both operates on the components that still exist.

## Interaction requirements

- Provide editor context-menu actions and documented, rebindable keyboard commands.
- Propose short default shortcuts, check for conflicts, and scope them to editable
  Markdown documents. Do not replace Ctrl+Space or globally change Tab behavior.
- Routine insertion and removal must not require the Command Palette.
- Expose edit/remove actions through a hover, native comment UI, or a similarly
  lightweight affordance. Avoid making users select complete HTML expressions.
- Show highlights and comment indicators in the source editor, not only preview.
- In normal preview, keep comments visible and visually distinct. Default comment
  color can follow the existing orange, with accessible light/dark theme styling.
- Keep inline annotations in the same rendered paragraph. Do not introduce blank
  lines, `<br>` tags, or standalone block HTML between consecutive prose lines.
- Offer plain, actionable messages when no annotation is at the caret.
- Do not force a document save after a command. Respect VS Code's normal save and
  Auto Save behavior, dirty buffers, and undo/redo.
- Provide a lightweight note-entry surface with a multiline text area, explicit
  Apply and Cancel controls, Ctrl+Enter to apply, and Escape to cancel. Initialize
  edits with the decoded existing note. A small extension-owned webview is
  acceptable for this input surface; keep the document in the normal source
  editor and built-in preview. Closing the surface cancels without edits.
- Bind note input to the captured document URI, document version, selection, and
  annotation occurrence. Switching tabs must never redirect an edit. If the
  document changes or closes before Apply, cancel safely and explain how to retry.

## Extension identity, commands, and settings

| Item | Required value |
| --- | --- |
| Package name | `markdown-commenter` |
| Display name | `Markdown Review` |
| Publisher | `local` |
| Extension identifier | `local.markdown-commenter` |
| Initial version | `0.1.0` |
| Package privacy | `private: true`; private VSIX distribution |
| License | MIT; include `LICENSE` and runtime third-party notices |
| VS Code engine | `^1.143.0`; use only stable APIs available at that minimum |
| Entry point | `./out/extension.js` |
| Activation | `onLanguage:markdown`, plus declared command contributions |
| Host placement | `extensionKind: ["workspace"]` for local Linux/Windows and WSL |
| Trust | Declare untrusted workspaces unsupported; explain Restricted Mode |
| Virtual workspaces | Declare unsupported in the initial release |

Operate on editable `markdown` documents with `file` or `vscode-remote` URIs in
the supported host matrix. Support untitled Markdown buffers through the same
in-memory APIs; notes persist after the user saves normally. Read-only resources
must not be modified; check edit success and report failures without partial
edits. Test loose files, single-folder and multiple-root workspaces. Do not use
Node filesystem paths to edit documents, and do not reject WSL just because it
is remote. Navigation may work in readable supported documents, but all mutation
entry points must enforce document and trust eligibility, including direct calls.

Register these IDs in both the manifest and command handlers:

| Command ID | Title suffix |
| --- | --- |
| `markdownReview.addComment` | Add Comment |
| `markdownReview.highlightSelection` | Highlight Selection |
| `markdownReview.highlightAndComment` | Highlight and Comment |
| `markdownReview.editComment` | Edit Comment |
| `markdownReview.removeComment` | Remove Comment |
| `markdownReview.removeHighlight` | Remove Highlight |
| `markdownReview.removeBoth` | Remove Both |
| `markdownReview.navigateReviews` | Navigate Reviews |

Contribute a Markdown Review editor context submenu and a current-file Quick Pick
list with position, passage/note excerpt, and edit/remove actions. Supply rebindable
defaults for all eight commands. Start with the chord prefix `Ctrl+Alt+R` and
second keys `A`, `H`, `C`, `E`, `D`, `U`, `B`, and `L`, respectively. Audit both
the prefix and full chords against built-in and enabled-extension bindings on
the test profiles. If a collision exists, choose a free consistent prefix and
record the final bindings in the README and compatibility report. This is an
implementation choice and does not require changing user keybindings. Scope
mutation bindings/menus to Markdown editor focus, writable documents, trust, and
enabled state; require a selection for highlight actions. Do not alter other
extensions, Ctrl+Space, or Tab behavior. Verify actual keypresses and menu clicks;
calling a handler directly does not establish shortcut or menu usability.

Define these configuration properties under `Markdown Review`:

| Key | Default | Behavior |
| --- | --- | --- |
| `markdownReview.enabled` | `true` | Resource-scoped boolean; disabling removes decorations/hover actions and prevents mutations, leaving persisted text intact |
| `markdownReview.authorLabel` | `"RMH"` | Resource-scoped nonempty single-line string; validate before insertion and encode as text |
| `markdownReview.debug` | `false` | Local diagnostic boolean; log counts/timings and host/version metadata, never document/comment contents or paths |

Author-label changes apply to new notes. Editing an existing note preserves its
stored author label. Do not rewrite existing notes on configuration changes.

## Storage and identity contract and feasibility gate

Use ordinary inline HTML, retaining readable Markdown when the extension is
disabled. Give newly created annotations unique IDs to associate a highlight
with its note and to avoid matching by text or stale line number.

Use this version 1 format after the feasibility gate passes. IDs and note text
below are illustrative, not literals to reuse:

```html
<mark data-rmh-version="1" data-rmh-id="example-id" data-rmh-role="highlight">editing contract</mark><span data-rmh-version="1" data-rmh-id="example-id" data-rmh-role="comment" data-rmh-author="RMH" style="color: #c06000;"> [RMH: Define this term.]</span>
```

The leading separator space is deliberately inside the comment element, so
removing a newly created note does not leave an extra inserted space. The ID here
is illustrative; generate unique IDs in real documents. Keep IDs stable when
editing a note. Generate IDs without network access, for example with
`crypto.randomUUID()`. A highlight-only annotation stores just the mark; a
standalone note stores just the span. The comment body has the fixed envelope
` [<author>: <note>]`; parse its elements and stored author rather than matching
arbitrary bracketed prose. Escape the author independently in attributes and text.

Pair a highlight and comment only when they are directly adjacent sibling
elements in the same paragraph or table cell, have the same ID/version, and have
valid roles. Never associate distant elements solely because their IDs match.
After removal of one component, the remaining element is independently managed.
Treat copied duplicate pairs as separate occurrences identified by current source
ranges and document version. Disambiguate in the review list by position/excerpt;
never delete every occurrence sharing an ID or silently renumber the document.
Keep a selected occurrence's ID stable during edits. Invalid/nested/ambiguous
pairings must not cause edits beyond an explicitly identified safe occurrence.

This format has not yet been tested. Before the full UI is implemented, make a
small parser/serializer and preview proof using paragraphs, wrapped prose,
emphasis, links, lists, and table cells. It must demonstrate exact add/remove
restoration, comment decoding, and readable built-in preview output. Record the
result and freeze the tested v1 syntax in fixtures. If the format fails, revise
this contract and its fixtures before implementing the remaining workflow; do
not claim the gate passed or silently reduce required behavior.
Normal renderers may strip styling; semantic text and original prose must survive.
Do not require raw CriticMarkup tokens to appear in ordinary rendered prose.

Treat comment input as text, never executable HTML. Encode HTML-sensitive
characters and Markdown-significant content where necessary, including pipes in
table cells. Ensure the displayed note is the entered text, and decoding for
editing restores it. Normalize note-input CRLF/CR to logical LF on entry, retaining
all other entered characters and spaces. Serialize note line feeds as `&#10;`,
tabs as `&#9;`, pipes as `&#124;`, and HTML-sensitive characters as entities;
escape remaining Markdown delimiters through tested entity encoding so note
text cannot become emphasis, links, images, code, or HTML. Literal entity-looking
input such as `&#10;` must remain literal text after one decode, not become a
newline. Store a note on one physical source line. Contribute local preview CSS
using `white-space: pre-wrap` on owned comment spans so logical newlines render
inside the inline element without inserting `<br>` or block HTML. Decode exactly
once for editing. Do not alter selected source text to escape a comment; the
source passage and comment are separate inputs. Disabling the extension may
collapse displayed whitespace, but readable note text remains in the file.

The parser must leave malformed owned markup and unknown storage versions intact.
Show a clear unsupported/damaged-annotation message when an action targets them;
never attempt a destructive best-effort repair or automatic migration. Navigation
may flag these occurrences as noneditable. A stored author or note must never be
used as executable markup, a command, a URL, or a webview script. If using a note
webview, use local resources, a restrictive CSP, text/value APIs, and validated
messages bound to the captured edit session. Contribute theme-aware preview and
editor styles; test contrast rather than assuming the illustrative orange works
in every supported theme.

## Existing snippet compatibility

The paper may already contain unversioned `<mark>...</mark>` highlights and the
orange `[RMH: ...]` spans shown above. Support editing/removing these legacy
annotations when identification is unambiguous.

- Recognize the specific legacy review-note pattern, not every `<span>`.
- Do not automatically treat every `<mark>` as an extension-owned highlight.
  An explicit action on a selected legacy mark can adopt/remove it; ambiguity
  requires user selection or confirmation.
- Preserve unrelated HTML, including the paper's deletion/insertion markup.
- Never silently migrate all notes or reformat the document when it is opened.
- If an explicit conversion command is offered, show its scope and make it
  undoable. Do not pretend original versus inserted whitespace is recoverable
  from ambiguous legacy text.

## Safe editing and parsing

Use document positions and a syntax-aware approach with source ranges. A broad
regular expression over the entire file is insufficient: annotation-looking
examples may occur in fenced code, inline code, HTML comments, or quoted examples
inside excluded syntax contexts. Ordinary quoted prose remains eligible. Also
exclude indented code, link destinations, image syntax, HTML attributes, raw
script/style blocks, and unrelated HTML element contents.

Make each action an atomic editor edit. Use the current in-memory document, not a
disk reread that can overwrite unsaved work. Revalidate document version and
target ranges after asynchronous input before applying a change. If text changed
under the command, recover safely or cancel with an explanation.

For the first release, support selections within one paragraph or one table cell.
Selections crossing block boundaries, partially cutting existing markup, or
overlapping annotations may be rejected with a clear message. Never silently
expand a selection or corrupt existing Markdown to accommodate it.

Permit complete inline emphasis and links within a selected passage when their
source delimiters remain balanced. Reject partial constructs, selections inside
link destinations or images, and caret insertion into existing tag syntax. Apply
the same syntax checks to standalone insertion. Text manually changed within an
otherwise valid annotation must be retained when wrappers are removed. Exact
round-trip restoration applies to untouched original prose; it must never mean
restoring an old snapshot over subsequent user edits.

For annotations created by the extension, adding then removing both must restore
the original document text exactly, including surrounding whitespace and line
endings. Each edit/removal must be undoable and redoable. Preserve UTF-8 text,
Unicode selections, LF and CRLF, links, and formatting. Do not run a formatter or
normalize an entire file as part of an annotation action.

## Suggested implementation shape

Use TypeScript and supported VS Code APIs. Keep command handlers, parsing and
serialization, range tracking, and presentation separate so each can be tested.

Native editor decorations and a small hover/context-menu interface are adequate
for an initial implementation. Consider the Comments API for management UI, but
persist annotations in the document; a native comment controller is not a storage
format. Prefer the built-in Markdown preview and documented preview contribution
points over a full custom editor. These are architectural suggestions, not reasons
to delay the core workflow.

Cache parsing by document URI and version, invalidate on document changes, and
dispose decorations, listeners, and note-entry sessions when no longer needed.
Analyze only open/requested Markdown documents; do not scan the workspace or
perform filesystem/network operations while updating decorations. Record parsing
and update timings on a representative large document in the compatibility
report and check that normal typing remains responsive.

Preview-side selection/commenting, multi-user threads, resolved-note archives,
batch cleanup, and clean export are follow-on features. A reliable source-editor
workflow is the MVP. Do not include AI integration, remote synchronization, or
automatic rewriting of the paper.

## Acceptance checks

Use small disposable fixtures, plus a copy of representative paper passages.

1. Select a phrase, invoke the direct shortcut, enter a note: the exact phrase is
   highlighted and the note appears beside it in the same paragraph.
2. Add a standalone note at the caret, then edit and remove it.
3. Remove comment only, highlight only, and both; confirm the other content is
   retained in each case. Adding/removing both restores the original text exactly.
4. Undo and redo every action, including the combined add action and removals.
5. Cancel input and test document changes while input is open; no stale edit is
   applied and unsaved user changes are preserved.
6. Annotate repeated identical phrases with different notes and remove only the
   intended annotation. Test duplicate IDs introduced by copy/paste.
7. Verify wrapped prose, LF/CRLF, Unicode/emoji, punctuation, emphasis, links, and
   table cells. Test comments containing `<`, `>`, `&`, quotes, pipes, and newlines.
8. Verify fenced/inline code examples and unrelated `<mark>`, `<span>`, `<del>`,
   `<ins>`, and `<sub>` elements are not accidentally treated as owned annotations.
9. Test the exact legacy snippet examples, including independent removal and
   ambiguous adjacency. Reject unsupported overlapping/cross-block selections.
10. Close and reopen the file; save, restart VS Code, and reinstall the extension:
    persisted notes remain recoverable from the Markdown alone.
11. Check light and dark preview themes, paragraphs, lists, and tables. Disabling
    the extension must leave understandable source and usable rendered text.
12. Test local Windows, local Linux, and Windows connected to WSL. All three
    environments are required for release sign-off. An unavailable environment
    is recorded as untested and leaves that release gate incomplete. Verify first
    use after installation and document any required reload.
13. Confirm normal use makes no network requests and needs no account or external
    executable. Inspect and document runtime dependencies.
14. Reject multiple selections, empty/whitespace-only notes, read-only edits,
    unsupported documents, and Restricted Mode mutations without changing text.
    Test untitled buffers, tab switches, closed documents, and edit failures.
15. Test literal entity strings, multiline notes, author-label changes, orphaned
    components, duplicate pairs, malformed markup, and unknown storage versions.
    Retain manual prose edits when removing wrappers.
16. Verify conflict-checked shortcuts and actual context-menu/hover actions in an
    installed normal window. Check coexistence with Markdown All in One,
    markdownlint, Markdown Mermaid, and `local.markdown-link-repair` where present.
17. Disable/re-enable and uninstall/reinstall the packaged extension. The document
    remains readable and annotations recover from the file without a sidecar.
    Reinstall a previous compatible VSIX as a rollback check after a later release.

## Build and package contract

Use Node.js 22.x and npm for development/builds and record the exact versions used
in the test report. The installed extension runs on VS Code's embedded Node
runtime; users must not need a separate Node installation. Pin development tools
and parser dependencies through a committed `package-lock.json`; a clean checkout
must build with `npm ci`. Use TypeScript with strict checking and esbuild to emit
a CommonJS Node bundle targeting Node 22, with `vscode` external. Keep the VS Code
type declarations aligned to the declared minimum API and verify on VS Code
1.143.0 plus the stable version used for release validation. Do not silently
raise the minimum or copy the reference project's historical installed-version
claims. Build/install tooling and test-host acquisition may require network
access; normal installed operation must not.

Create this minimum source layout (equivalent finer module splits are allowed):

| Path | Responsibility |
| --- | --- |
| `package.json`, `package-lock.json`, `tsconfig.json` | Identity, contributions, locked tools/dependencies, strict compiler settings |
| `src/extension.ts` | Activation, lifecycle, settings, host/document eligibility |
| `src/commands.ts` | Atomic commands and captured asynchronous edit sessions |
| `src/annotations.ts` | Syntax-aware parsing, source ranges, occurrence identity |
| `src/serialization.ts` | Versioned storage, text encoding/decoding, legacy recognition |
| `src/presentation.ts` | Decorations, hover actions, current-file navigation |
| `media/preview.css` | Theme-aware built-in preview styling |
| `media/` | Any local note-entry scripts/styles; no remote resources |
| `scripts/build.cjs`, `scripts/notices.cjs` | Bundling and deterministic runtime-license notice generation |
| `scripts/run-gate.cjs`, `scripts/run-integration.cjs` | Feasibility/coexistence and Extension Development Host runners |
| `scripts/check-package.cjs`, `scripts/run-installed.cjs` | VSIX contents validation and isolated installed-artifact smoke tests |
| `test/`, `test/fixtures/` | Unit/integration checks and disposable fixture templates |
| `README.md`, `CHANGELOG.md`, `COMPATIBILITY.md` | Usage/deployment, releases, measured test evidence and limitations |
| `LICENSE`, `THIRD_PARTY_NOTICES.md`, `.vscodeignore`, `.gitignore` | License compliance and artifact exclusions |
| `evidence/` | Sanitized results for this extension and exact tested build |

Expose these script names with the stated behavior. Runners may use the installed
VS Code or `@vscode/test-electron`; pin downloaded host versions and record the
actual executable/version. Scripts must work on Windows and Linux without
hard-coded user installation paths or shell-specific command syntax.

| npm script | Required behavior |
| --- | --- |
| `compile` | `tsc -p . --noEmit` followed by the esbuild script; bundle production and test entry points separately |
| `test` | Compile and run Node unit tests, for example `node --test test/unit.cjs` |
| `test:gate` | Compile and run parser/preview feasibility and required-extension coexistence checks in isolated hosts |
| `test:integration` | Compile and run real VS Code API tests with disposable documents/profiles |
| `notices` | Generate/update notices for all bundled runtime dependencies and their transitive licenses |
| `package` | Compile, generate notices, then run `vsce package --allow-missing-repository --no-rewrite-relative-links --no-dependencies` |
| `test:package` | Validate the generated VSIX manifest and production file contents, including required assets/licenses and exclusions |
| `test:installed` | Install the selected VSIX into an isolated test profile/extension directory and exercise the packaged production code |

The `package` command derives `markdown-commenter-<version>.vsix` from
`package.json`. Bundle all runtime dependencies before using `--no-dependencies`;
that option alone does not make dependencies available. Include the manifest,
production bundle, local preview/note-entry assets, README, changelog, compatibility
report, license, and notices. Exclude source/test entry points, fixtures, evidence,
this implementation brief, `node_modules`, maps, caches, test profiles, logs, prior
VSIX files, and unrelated workspace content. Validate exclusions against the
actual archive rather than assuming `.vscodeignore` is sufficient. Build from
source in the project folder, never by patching installed extension files.

Provide `.gitignore` entries for generated bundles/VSIX files, dependency folders,
`.test-runtime/`, npm caches, and any downloaded test-host directories. Keep
temporary profiles/settings local and ignored. Store only sanitized evidence;
do not commit copied personal settings or private paper contents. Never clean up
a user's normal VS Code profile or other extension's installation.

## Test execution and release gates

Use the same exact production sources for packaging and verification. Each test
runner must report failures with a nonzero exit code and record passed, failed,
skipped, and untested checks separately. Do not count skipped or unavailable
checks as passing. Map acceptance checks 1-17 to automated tests or explicit
manual checklist entries in `COMPATIBILITY.md`.

### Unit checks

Exercise syntax recognition/exclusions, valid selection boundaries, serialization
and single decoding, author preservation, duplicate occurrence isolation, malformed
and future-version handling, legacy ambiguity, and exact LF/CRLF/Unicode text
round trips. Cover every mutation and independent removal sequence, including
user edits inside a highlight. Use whole-document equality assertions where exact
restoration is required. Test multiline/pipe/entity-heavy comments in table cells
and Markdown-heavy notes without executing or interpreting entered markup.

### VS Code integration checks

Run in real Extension Development Hosts using disposable workspaces and isolated
user-data/extension directories. Test registered commands and contribution
availability, actual in-memory edits, dirty-buffer/disk preservation, document
version rejection, cancellation, undo/redo boundaries, setting changes, decorations,
navigation, and reload/reopen behavior. Cover untitled, loose-file, single-root,
and multiple-root cases. Test read-only edit rejection through a controlled
read-only test resource without changing permissions on user documents.

Provide both a baseline host with built-in Markdown support and a coexistence
host with the relevant installed Markdown extensions enabled. Record availability,
enablement, versions, and what was actually exercised; installation alone does
not prove compatibility. Do not change the user's normal enablement/settings to
construct the test host. Link Repair is Windows-only: test its shared Markdown
workflow there and its expected abstention in unsupported hosts; do not require
it to function on Linux/WSL for this extension's tests to pass.

### Preview and actual UI checks

Verify the built-in preview using paragraphs, lists, tables, emphasis, links,
existing unrelated HTML, multiline comments, and hostile-looking literal note
text. Check light, dark, and high-contrast themes. Test actual shortcuts, context
menus, hover actions, list navigation, multiline input, focus/tab switching, and
cancel controls. Automated renderer output checks complement actual VS Code
preview inspection; neither a mocked renderer nor direct handler calls replace
the corresponding editor/UI checks. If a check is manual, record the tester,
date, environment, fixture, action, and observed outcome.

### Installed artifact and platform checks

Install the packaged VSIX into an isolated normal VS Code test window with no
`--extensionDevelopmentPath` or source-extension override. A test-only observer
may run separately, but prove the extension under test loads from the installed
package and matches the tested bundle. Exercise add/edit/remove, undo/redo,
preview, disable/re-enable, persistence after restart, and uninstall/reinstall.
Record VSIX SHA-256, extension ID/version, installed bundle hash, host versions,
profile, and installation location. Keep the VSIX unchanged after this check.

Run core integration, installed-artifact, preview, and interaction checks on local
Windows, local Linux, and Windows-to-WSL. Verify the declared minimum VS Code
version and release-validation stable version on Windows; use compatible matching
client/server versions for WSL and record the versions used on every platform.
If an environment is unavailable, continue other work but leave its gate open;
do not call the full release complete or claim verified cross-platform support.

### Release sequence

From a clean dependency installation in the extension root, run:

```powershell
Set-Location "C:\q\arc\projects\vscode\markdown-commenter"
npm ci
npm test
npm run test:gate
npm run test:integration
npm run package
npm run test:package
npm run test:installed
```

On Linux/WSL run the same npm commands from the checkout's actual path; the
Windows `Set-Location` command is only a Windows example. The installed-test
runner may accept `--vsix <path>` after `--` to select a specific artifact and
must otherwise resolve the current manifest version unambiguously.

Complete the manual checks and platform matrix before final delivery. Record
the source revision when available (or source hashes and dirty state), build
tools, dependency inventory, test commands/results, and known limitations. Check
runtime source and observe extension-owned activity for network/process use;
distinguish VS Code's own background traffic from extension behavior. Record
timings on a representative large Markdown fixture and retained responsiveness.

Include the latest compatibility report in the VSIX. If the report or any other
packaged file changes after testing, rebuild the VSIX and repeat package validation
and installed-artifact smoke checks on that final artifact. Store final hashes
and installation evidence separately in `evidence/` to avoid a circular
self-hash requirement. Release requires all mandatory checks passing, no unresolved
document-corruption issue, and a clear distinction between automated, manual,
unsupported, and untested coverage. Hosted CI is optional; local scripts and
evidence are required.

## Private deployment and maintenance

Mirror `markdown-link-repair`'s procedure, using this extension's identity and
paths. A development host is for testing; normal use must work after VSIX
installation without a development window, source tree, npm, or network access.

### Initial Windows installation

After release checks pass and installation is requested, select the **Default**
profile in a normal VS Code window, run **Extensions: Install from VSIX...**, and
select `markdown-commenter-0.1.0.vsix` from this project. Reload the window if
requested. Equivalent PowerShell commands:

```powershell
code --profile "Default" --install-extension "C:\q\arc\projects\vscode\markdown-commenter\markdown-commenter-0.1.0.vsix"
code --profile "Default" --list-extensions --show-versions |
    Select-String '^local\.markdown-commenter@'
```

Verify `local.markdown-commenter@0.1.0`, enabled state, and activation in the
intended normal window, then perform add/edit/remove and preview smoke checks on
a disposable Markdown file. Listing an installed version alone does not prove
activation. Do not change other extensions or global Markdown settings.
Installation in Default does not automatically install into other named profiles.
Record actual installation evidence rather than copying the reference report.

### Linux and WSL installation

Use the same universal, platform-independent VSIX on Linux; install through
**Install from VSIX...** in the intended profile, or run
`code --profile "Default" --install-extension /absolute/path/markdown-commenter-0.1.0.vsix`
and verify with `code --profile "Default" --list-extensions --show-versions`.

For WSL, open the intended WSL remote window with the intended client profile.
Install the VSIX into that WSL workspace extension host using the Extensions UI,
and confirm **Markdown Review** appears installed/enabled for that WSL target,
not only in the Windows local extension list. Verify workspace-host activation
with **Developer: Show Running Extensions** and exercise the full workflow on a
disposable file in the WSL filesystem. If using the CLI, run `code` from the WSL
terminal associated with that remote window, use a WSL-accessible VSIX path, and
record/verify the resulting remote installation. The Windows Default-profile
listing does not establish installation in WSL. Document exact tested steps.

### Upgrade, reinstall, and rollback

Keep publisher and package name stable across versions. For subsequent patches,
update version/lockfile and changelog, rerun release gates, package, install, reload,
and verify. The initial release remains `0.1.0`; do not increment it merely to
perform the first build. For a later patch:

```powershell
Set-Location "C:\q\arc\projects\vscode\markdown-commenter"
npm version patch --no-git-tag-version
# Run the build/test/package release sequence for the new version, then:
code --profile "Default" --install-extension "C:\q\arc\projects\vscode\markdown-commenter\markdown-commenter-0.1.1.vsix" --force
code --profile "Default" --list-extensions --show-versions |
    Select-String '^local\.markdown-commenter@'
```

Use the actual generated versioned filename. Compiling source alone does not
update the installed extension. This private VSIX has no Marketplace update
feed; upgrades are manual. Retain the prior VSIX and its report/hash. Roll back
by reinstalling that artifact with `--force`, reloading, verifying the old version,
and rerunning the normal-window smoke check. Apply upgrades/rollback separately
to every intended profile and WSL target. Storage v1 must remain compatible across
patches; any future storage change needs an explicit compatibility/migration plan.
Do not rewrite documents during install, upgrade, rollback, or activation.

### Disable and uninstall

For a temporary pause, set `markdownReview.enabled` to `false` or disable
**Markdown Review** in Extensions. Uninstall from the intended profile through
Extensions, or on Windows:

```powershell
code --profile "Default" --uninstall-extension local.markdown-commenter
code --profile "Default" --list-extensions --show-versions |
    Select-String '^local\.markdown-commenter@'
```

Reload if requested and verify the identifier is absent after uninstall. Remove
it separately from any WSL host/other profile where installed. Close development
windows that could still load a source copy. Persisted inline notes/highlights
stay in the Markdown; uninstall must not erase review content or clean up user
documents. Optional user settings/keybinding customizations can be removed by the
user. No database, sidecar cleanup, or changes to other extensions are required.

## Delivery

Provide inspectable source, a reproducible build/package command with a lockfile,
a locally installable VSIX, a version number, concise release notes, and a test
report distinguishing automated checks from actual editor/preview checks. Include
a short usage guide for adding, editing, and removing annotations using shortcuts
and the right-click menu. Explain the stored syntax and legacy limitations.

Deliver all source/build/test files, lockfile, README with actual shortcuts and
installation/upgrade/rollback/removal procedures, changelog, MIT license, runtime
notices, compatibility report, sanitized evidence, and the final tested versioned
VSIX with SHA-256. State the supported VS Code/platform matrix, annotation v1
syntax, legacy limits, and any remaining limitations. Do not describe the
specification itself as delivered functionality. The source must reproduce a
functionally equivalent package from locked dependencies; byte-for-byte archive
identity is not required because archive timestamps may differ.

A private local installation is the delivery route. Packaging is part of building;
installation into the user's normal profile follows an instruction to install.
This document update alone does not authorize implementation, installation,
committing, or publishing. Marketplace or remote-repository publication requires
explicit authorization. Existing authorization in a later task remains effective;
do not request it again merely because this document describes a boundary.

## Compact format amendment — 2026-11-29

This amendment supersedes the version 1 serialization requirements for new reviews.
The current project root is `C:\q\arc\projects\vscode\markdown-commenter`.
Deployment continues to follow the private local VSIX model of markdown-link-repair.

New reviews use `<mark data-rmh2="a7f39c12">passage</mark>` and an adjacent
`<span data-rmh2="a7f39c12"> [RMH: note]</span>`. Generate an eight-character
lowercase hexadecimal ID that does not occur in the current document. Element
names identify roles; the data attribute identifies the storage version. Store
the author in the bracketed note, escaping delimiter characters so parsing is
unambiguous. Escape HTML/Markdown syntax and autolink triggers, retain ordinary
punctuation and Unicode, and decode entities exactly once. Keep paragraph/table
behavior and logical multiline notes. Supply styles once through preview CSS.

Continue reading, editing, navigating and removing version 1 and supported legacy
annotations. Editing preserves the existing format. Provide **Convert Reviews in
This File to Compact Format** in the Command Palette, right-click menu and
Ctrl+Alt+J action menu (the latter when version 1 reviews exist). Convert recognized
version 1 occurrences only, with distinct IDs for copied occurrences. Preserve
highlighted source, decoded note text, authors, line endings and unrelated text.
Leave legacy, compact, malformed, future-version and code-example content untouched.
Apply the entire conversion as one undoable edit, check document version, never
save automatically, and make rerunning it a no-op. Downgrade guidance must state
that older releases cannot manage version 2 markup.

Test old/new editing and independent removal, exact conversion invariants, single
undo/redo, duplicate IDs, literal entities, punctuation, author delimiters, multiline
notes, tables, code exclusion and repeated conversion. Verify the packaged code in
VS Code, increment the extension version, inspect the VSIX, install into the user's
Default profile when authorized, and record hashes and actual compatibility limits.

## Official implementation references

Consult current documentation when implementing. Verify APIs against the declared
minimum and tested versions; links and historical reports are not test evidence.

- [VS Code API: text edits, decorations, comments, and UI](https://code.visualstudio.com/api/references/vscode-api)
- [Commands, menus, and keybinding contribution points](https://code.visualstudio.com/api/references/contribution-points)
- [Extending the built-in Markdown preview](https://code.visualstudio.com/api/extension-guides/markdown-extension)
- [Snippet variables, including selected text](https://code.visualstudio.com/docs/editing/userdefinedsnippets#_variables)
- [Extension runtime permissions and publisher trust](https://code.visualstudio.com/docs/configure/extensions/extension-runtime-security)
- [Extension manifest and compatibility fields](https://code.visualstudio.com/api/references/extension-manifest)
- [Testing extensions in VS Code](https://code.visualstudio.com/api/working-with-extensions/testing-extension)
- [Bundling extension dependencies](https://code.visualstudio.com/api/working-with-extensions/bundling-extension)
- [Packaging and installing private VSIX files](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#packaging-extensions)
- [Remote extension hosts and WSL placement](https://code.visualstudio.com/api/advanced-topics/remote-extensions)
