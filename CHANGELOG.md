# Changelog

## 0.1.9 - 2026-12-10

Analyze annotated Markdown on a background worker. Consecutive edits share
one pending refresh per document. Highlights, hovers and review actions use
the same versioned result. The Output channel identifies superseded results
and reports worker parse time.

## 0.1.8 - 2026-12-10

Restore Add and Highlight actions in prose after angle-bracket links, tag
examples in code or inline path placeholders such as `<case-id>`. Review
discovery and selection validation now use the same Markdown-aware HTML
boundaries, including when locating a review for editing or removal.

## 0.1.7 - 2026-12-10

Timestamp the Markdown Review Output channel in local time. The startup line
identifies the active extension build. Debug lookup lines identify the file,
document version, trigger, annotation count and elapsed time.

## 0.1.6 - 2026-12-10

Skip Markdown and HTML parsing during annotation lookup when a document has
no possible opening `mark` or `span` tag. This removes a typing delay in large
Markdown files without review markup.

## 0.1.5 - 2026-12-01

Fix file-backed hover actions incorrectly reporting that an open document was
closed. Keep document URIs inside the extension and send only an opaque token
through command links. Add command-opener decoding regressions for all hover
actions and a packaged-code test mode that does not launch VS Code.

## 0.1.4 - 2026-12-01

Fix hover actions failing after unrelated document edits while caret actions work.
Track the original hovered occurrence through outside edits and revalidate it
before applying the shared action. Retire links when their review changes or is
deleted; never select a copied occurrence or use an unrelated current caret.
Preserve single-step undo and the existing viewport behavior.

## 0.1.3 - 2026-11-30

Preserve the top visible source row across the action menu, comment input,
Apply, and cancellation, including word-wrapped rows. Keep the existing
selection and undo behavior. Track document changes above the viewport and
retain the changed-document guard. Explicit review navigation still navigates.

## 0.1.2 — 2026-11-29

New reviews use compact version 2 markup with short IDs, readable punctuation,
and shared preview styling. Version 1 and legacy reviews remain supported.
Added a file-wide version 1 conversion command to the action menu, Command Palette,
and context menu. Conversion is explicit, preserves note/author/passage content,
and supports one-step undo/redo without saving the document.

## 0.1.1 — 2026-11-29

Ctrl+Alt+J now opens a visible action menu instead of waiting for a second letter.
Add actions follow the selection; Edit/Remove actions appear for recognized review
components. The menu captures the document and selection and cancels safely if the
document changes. Find Reviews provides a direct way to locate existing notes.
Improved the no-annotation message and empty-review-list guidance.

## 0.1.0 — 2026-11-29

Initial private implementation: inline highlight/comment commands, multiline note
entry, independent removal, hover actions, review navigation, persistent versioned
HTML, legacy snippet support, preview styles, and local VSIX packaging.
