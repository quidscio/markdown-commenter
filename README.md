# Markdown Review

Private VS Code extension `local.markdown-commenter`, version 0.1.1.
Press **Ctrl+Alt+J** once to open the **Markdown Review** action menu.

- With text selected, choose **Add Comment and Highlight**.
- With a caret in plain text, choose **Add Comment**.
- Inside an existing review, choose **Edit Comment**, **Remove Comment**,
  **Remove Highlight**, or **Remove Both**, as applicable.
- Choose **Find Reviews in This File** to locate a review without hunting for its tags.

Use arrow keys and Enter, or type an action name. There is no second-letter chord.
Escape closes the menu without changes. Note entry uses Apply or Ctrl+Enter;
Escape cancels. The selection is preserved while the menu/input is open.
Right-click actions and annotation hover links remain available. Individual commands
can be assigned custom shortcuts through VS Code's Keyboard Shortcuts editor.

Use one selection within a paragraph or table cell. Code, partial markup,
cross-block selections and unrelated HTML contents are rejected. Settings:
`markdownReview.authorLabel` defaults to RMH; `markdownReview.enabled` defaults
to true. Author changes affect newly added notes. Documents must be trusted.
The multiline note input preserves selection; a changed document cancels Apply.

## Installation

Select VS Code's Default profile, use **Extensions: Install from VSIX...**, and
select the versioned VSIX in this folder. Reload if requested. Equivalent:

```powershell
code --profile "Default" --install-extension "C:\q\arc\projects\vscode\markdown-commenter\markdown-commenter-0.1.1.vsix"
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

Version 1 uses inline `mark` and `span` elements with `data-rmh-version`,
`data-rmh-id`, and `data-rmh-role`. Comment spans also store the author. Adjacent
matching elements form a review; copied duplicate IDs remain separate occurrences.
Notes are entity-encoded text; logical newlines use `&#10;` and preview CSS.
No sidecar, database, network service, or account is used. Unknown versions and
malformed markup are not repaired automatically. Unambiguous orange RMH snippet
notes can be edited/removed. Legacy highlight removal requires explicit selection
when no paired RMH note identifies it. Legacy inserted spaces are retained because
their provenance cannot be recovered. No automatic migration occurs.




