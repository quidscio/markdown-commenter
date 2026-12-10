import {
  analyzeDocument,
  DocumentAnalysis,
  validateAnalyzedSelection,
} from "./annotations";
export type ReviewAction = {
  label: string;
  command: string;
  description?: string;
};
export function reviewActions(
  text: string,
  start: number,
  end: number,
): ReviewAction[] {
  return actionsForSelection(analyzeDocument(text), start, end);
}
export function actionsForSelection(
  analysis: DocumentAnalysis,
  start: number,
  end: number,
): ReviewAction[] {
  const items: ReviewAction[] = [];
  const matches = analysis.items.filter(
    (r) => start >= r.start && start < r.end,
  );
  const current = matches.length === 1 ? matches[0] : undefined;
  if (current?.comment)
    items.push(
      {
        label: "Edit Comment",
        command: "editComment",
        description: current.comment.note.replace(/\s+/g, " ").slice(0, 100),
      },
      {
        label: "Remove Comment",
        command: "removeComment",
        description: "Keep the highlighted words",
      },
    );
  const removableHighlight =
    current?.highlight &&
    (!current.highlight.legacy ||
      current.comment ||
      (start === current.start && end === current.end));
  if (removableHighlight)
    items.push({
      label: "Remove Highlight",
      command: "removeHighlight",
      description: "Keep the words and any comment",
    });
  if (current?.comment && removableHighlight)
    items.push({
      label: "Remove Both",
      command: "removeBoth",
      description: "Keep the original words",
    });
  if (!current) {
    try {
      validateAnalyzedSelection(analysis, start, end);
      if (start === end)
        items.push({
          label: "Add Comment",
          command: "addComment",
          description: "Insert a note at the caret",
        });
      else
        items.push(
          {
            label: "Add Comment and Highlight",
            command: "highlightAndComment",
            description: "Attach a note to the selected words",
          },
          { label: "Highlight Selection", command: "highlightSelection" },
        );
    } catch {
      /* Unsupported selections offer navigation without a failed edit. */
    }
  }
  items.push({
    label: "Find Reviews in This File",
    command: "navigateReviews",
    description: "Locate an existing comment or highlight",
  });
  const old = analysis.items.filter(
    (r) => (r.highlight || r.comment)?.format === 1,
  ).length;
  if (old)
    items.push({
      label: "Convert Reviews in This File to Compact Format",
      command: "convertToCompact",
      description: `${old} version 1 review(s); undo with Ctrl+Z; legacy snippets unchanged`,
    });
  return items;
}
