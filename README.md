# Markdown Review

Private VS Code extension `local.markdown-commenter`, version 0.1.9.
Press **Ctrl+Alt+J** once to open the **Markdown Review** action menu.

- With text selected, choose **Add Comment and Highlight**.
- With a caret in plain text, choose **Add Comment**.
- Inside an existing review, choose **Edit Comment**, **Remove Comment**,
  **Remove Highlight**, or **Remove Both**, as applicable.
- Choose **Find Reviews in This File** to locate a review without hunting for its tags.

Use arrow keys and Enter, or type an action name. There is no second-letter chord.
Escape closes the menu without changes. Note entry uses Apply or Ctrl+Enter;
Escape cancels. The selection is preserved while the menu/input is open.
Adding or canceling a comment restores the previous top visible source row,
including a row within a wrapped line, instead of recentering the selection.
Right-click actions and annotation hover links remain available. Individual commands
can be assigned custom shortcuts through VS Code's Keyboard Shortcuts editor.
Hover actions track the hovered occurrence through edits elsewhere in the file.
If that review changes, is deleted, or becomes unsupported markup, reopen its
hover. Old hover links also expire when the document closes, the extension
reloads, or 256 newer hovers have been created. They never fall back to another
review with a copied ID or to the current caret.
Hover links carry only an opaque token. File paths stay inside the extension so
command-link decoding cannot change the document identity.

Use one selection within a paragraph or table cell. Code, partial markup,
cross-block selections and unrelated HTML contents are rejected. Settings:
`markdownReview.authorLabel` defaults to RMH; `markdownReview.enabled` defaults
to true. Author changes affect newly added notes. Documents must be trusted.
The multiline note input preserves selection; a changed document cancels Apply.

To investigate typing delays, enable `markdownReview.debug` and open
**Output > Markdown Review**. Each `Parse` line starts with the lookup's local
start time and identifies the file, document version, trigger and analysis
duration. For annotated files, `mode=worker` measures parsing on a background
thread. Editing can continue while it runs. Highlight refresh waits for a
180 ms pause in edits. Newer versions replace pending work.
`outcome=superseded` means an edit or document closure invalidated a running
result. Hover and review commands can request the current version immediately.
A command issued after a change may wait for its analysis. The startup line
identifies the active extension version after a window reload.

## Installation

Select VS Code's Default profile, use **Extensions: Install from VSIX...**, and
select the versioned VSIX in this folder. Reload if requested. Equivalent:

```powershell
code --profile "Default" --install-extension "C:\q\arc\projects\vscode\markdown-commenter\markdown-commenter-0.1.9.vsix"
code --profile "Default" --list-extensions --show-versions | Select-String '^local\.markdown-commenter@'
```

Check activation and a disposable document after installation. Other profiles
need separate installation. For WSL, install from the WSL remote window and
confirm installation in that remote workspace host. The universal VSIX also
targets Linux desktop. See COMPATIBILITY.md for actual verified coverage.

## Build and maintain

Node 22/npm are build tools, not runtime prerequisites. Run `npm ci`, `npm test`,
`npm run test:gate`, `npm run test:integration`, `npm run package`,
`npm run test:package`, then `npm run test:installed`. Integration runners use
`VSCODE_EXE` when provided, otherwise the standard Windows location or `code`.
Tests use `.test-runtime` profiles and disposable documents. No publication occurs.

For verification without starting an editor, run `npm test`, `npm run test:gate`,
`npm run package`, `npm run test:package`, and `npm run test:packaged-headless`.
The last command exercises production code extracted from the VSIX using a
simulated VS Code host. It does not replace real extension-host or UI testing.

Increment subsequent versions with `npm version patch --no-git-tag-version`,
update CHANGELOG.md, rerun verification, and install the generated VSIX with
`--force`. Keep the previous VSIX for rollback using the same installation
command. Reload and verify the resulting version. Edit source here, never
installed files. There is no Marketplace update feed.

Disable with `markdownReview.enabled: false` or Extensions. Uninstall with
`code --profile "Default" --uninstall-extension local.markdown-commenter`.
Remove separately from WSL/other profiles. Notes remain in documents; uninstall
does not erase content. Existing snippets and other extensions are untouched.

## Stored annotations

New annotations use compact version 2 storage:

```html
<mark data-rmh2="a7f39c12">Highlighted words</mark><span data-rmh2="a7f39c12"> [RMH: Why? A readable note.]</span>
```

The shared extension stylesheet supplies preview colors. Each occurrence gets a
short ID; adjacent matching elements form a review. No repeated inline style,
role, version, or author attributes are needed. Normal punctuation stays readable;
HTML/Markdown delimiters are escaped and logical newlines use `&#10;`.
Without the extension, the inline text remains readable, but other renderers need
equivalent CSS for comment colors and multiline layout.

Existing version 1 reviews remain editable/removable, and edits retain their
original format. To convert them, open the document, press **Ctrl+Alt+J**, and choose
**Convert Reviews in This File to Compact Format**. The Command Palette and
right-click Markdown Review menu offer the same command. It converts all recognized
version 1 occurrences in the active file, preserving highlighted source and decoded
note text/author. One **Ctrl+Z** undoes the whole conversion; redo restores it.
The command does not save the document. Already compact reviews, unversioned legacy
snippets, code examples and unsupported markup are unchanged. Copied IDs get separate
new IDs. The command is safe to rerun. Earlier extension releases cannot manage
version 2 annotations; undo conversion before downgrading if needed.

No sidecar, database, network service, or account is used. Unknown versions and
malformed markup are not repaired automatically. Unambiguous orange RMH snippet
notes can be edited/removed. Legacy highlight removal requires explicit selection
when no paired RMH note identifies it. Legacy inserted spaces are retained because
their provenance cannot be recovered. No automatic migration occurs.




