import { fromMarkdown } from "mdast-util-from-markdown";
import { gfm } from "micromark-extension-gfm";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { parseFragment } from "parse5";
import { decodeHTML } from "entities";
import { randomBytes } from "node:crypto";
export type Part = {
  start: number;
  end: number;
  innerStart: number;
  innerEnd: number;
  id: string;
  role: string;
  author: string;
  note: string;
  legacy: boolean;
  format: 0 | 1 | 2;
  separator: string;
};
export type Review = {
  start: number;
  end: number;
  highlight?: Part;
  comment?: Part;
};
// Text content, not HTML attributes. Preserve prose punctuation and Unicode.
// Escape Markdown delimiters and autolink triggers as well as HTML syntax.
export const encode = (s: string) =>
  s
    .replace(/[&<>*_`\[\]\\|~\n\r\t:@]/g, (c) => `&#${c.codePointAt(0)};`)
    .replace(/www\./gi, (s) => s.slice(0, 3) + "&#46;");
const attribute = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.codePointAt(0)};`);
export function compactId(source = ""): string {
  let id: string;
  do {
    id = randomBytes(4).toString("hex");
  } while (source.includes(id));
  return id;
}
export function comment(
  note: string,
  author: string,
  id: string,
  format: 1 | 2 = 2,
  separator = " ",
) {
  if (!note.trim() || !author.trim() || /[\r\n]/.test(author))
    throw Error("Enter a note and a single-line author label.");
  const body = `${separator}[${encode(author)}: ${encode(note.replace(/\r\n?/g, "\n"))}]`;
  return format === 2
    ? `<span data-rmh2="${attribute(id)}">${body}</span>`
    : `<span data-rmh-version="1" data-rmh-id="${attribute(id)}" data-rmh-role="comment" data-rmh-author="${attribute(author)}" style="color: #c06000;">${body}</span>`;
}
export function wrap(
  prose: string,
  note?: string,
  author = "RMH",
  highlight = true,
  source = "",
) {
  const id = compactId(source);
  return (
    (highlight ? `<mark data-rmh2="${id}">${prose}</mark>` : prose) +
    (note === undefined ? "" : comment(note, author, id))
  );
}
function tree(text: string): any {
  return fromMarkdown(text, {
    extensions: [gfm()],
    mdastExtensions: [gfmFromMarkdown()],
  });
}
function walk(n: any, f: (n: any) => void) {
  f(n);
  for (const c of n.children || []) walk(c, f);
}
function visitHtmlElements(
  text: string,
  ast: any,
  visit: (node: any, end: number, nested: boolean, closed: boolean) => void,
) {
  const ranges: { start: number; end: number; blockEnd: number }[] = [];
  function collect(node: any, blockEnd: number) {
    if (["paragraph", "heading", "tableCell"].includes(node.type))
      blockEnd = node.position.end.offset;
    if (node.type === "html") {
      ranges.push({
        start: node.position.start.offset,
        end: node.position.end.offset,
        blockEnd,
      });
    }
    for (const child of node.children || []) collect(child, blockEnd);
  }
  collect(ast, text.length);
  if (!ranges.length) return;

  // Only Markdown HTML tokens can introduce tags. Replacing other '<'s
  // one-for-one preserves UTF-16 offsets for parse5 and VS Code edits.
  let i = 0;
  const tokens = new Map<number, (typeof ranges)[number]>();
  const html = text.replace(/</g, (match, offset: number) => {
    while (i < ranges.length && ranges[i].end <= offset) i++;
    const range = ranges[i];
    if (!range || offset < range.start) return " ";
    tokens.set(offset, range);
    return match;
  });
  function scan(node: any, parentEnd: number) {
    const loc = node.sourceCodeLocation;
    const opening = loc?.startTag && tokens.get(loc.startTag.startOffset);
    if (node.tagName && opening && loc.startTag.endOffset <= opening.end) {
      const closing = loc.endTag && tokens.get(loc.endTag.startOffset);
      const closed = !!closing && loc.endTag.endOffset <= closing.end;
      // Unclosed inline markup belongs to its Markdown block. parse5 can
      // otherwise extend a path placeholder such as <case-id> to EOF.
      const end = closed
        ? loc.endOffset
        : Math.min(loc.endOffset, opening.blockEnd);
      visit(node, end, loc.startOffset < parentEnd, closed);
      parentEnd = Math.max(parentEnd, end);
    }
    for (const child of node.childNodes || []) scan(child, parentEnd);
  }
  scan(parseFragment(html, { sourceCodeLocationInfo: true }), 0);
}
export function mayHaveReviews(text: string) {
  return /<(?:mark|span)\b/i.test(text);
}

export type DocumentAnalysis = {
  items: Review[];
  selection?: {
    containers: Uint32Array;
    excluded: Uint32Array;
    formatting: Uint32Array;
  };
};

export function analyzeDocument(text: string) {
  const ast = tree(text);
  const containers: number[] = [],
    excluded: number[] = [],
    formatting: number[] = [];
  walk(ast, (n) => {
    if (!n.position) return;
    const a = n.position.start.offset,
      b = n.position.end.offset;
    switch (n.type) {
      case "paragraph":
      case "tableCell":
        containers.push(a, b);
        break;
      case "code":
      case "inlineCode":
      case "html":
      case "image":
      case "imageReference":
      case "definition":
        excluded.push(a, b);
        break;
      case "link":
      case "linkReference":
      case "emphasis":
      case "strong":
      case "delete":
        formatting.push(a, b);
        break;
    }
  });
  if (!text.length) containers.push(0, 0);
  const parts: Part[] = [];
  visitHtmlElements(text, ast, (n, end, nested, closed) => {
    excluded.push(n.sourceCodeLocation.startOffset, end);
    if (nested || !["mark", "span"].includes(n.tagName)) return;
    const loc = n.sourceCodeLocation;
    const attrs = Object.fromEntries(
      (n.attrs || []).map((a: any) => [a.name, a.value]),
    );
    if (closed) {
      const raw = text.slice(loc.startTag.endOffset, loc.endTag.startOffset),
        version = attrs["data-rmh-version"];
      const compact = attrs["data-rmh2"] !== undefined;
      const legacy = !Object.keys(attrs).some((k) => k.startsWith("data-rmh"));
      const role = n.tagName === "mark" ? "highlight" : "comment";
      // Split the raw envelope before decoding, so author labels containing
      // ': ' and literal entity strings remain unambiguous and reversible.
      const compactBody = /^( ?)[\[](.+?): ([\s\S]*)\]$/.exec(raw);
      const author = compact
        ? compactBody
          ? decodeHTML(compactBody[2])
          : ""
        : legacy
          ? "RMH"
          : attrs["data-rmh-author"];
      const decoded = decodeHTML(raw),
        prefix = legacy ? "[RMH: " : ` [${author}: `;
      const valid = compact
        ? /^[a-f0-9]{8}$/.test(attrs["data-rmh2"]) &&
          Object.keys(attrs).every((k) => k === "data-rmh2") &&
          (role === "highlight" ||
            (!!compactBody && !!author.trim() && !/[\r\n]/.test(author)))
        : legacy
          ? role === "highlight" ||
            (/color\s*:\s*#c06000\s*;?/i.test(attrs.style || "") &&
              decoded.startsWith(prefix) &&
              decoded.endsWith("]"))
          : version === "1" &&
            !!attrs["data-rmh-id"] &&
            attrs["data-rmh-role"] === role &&
            (role === "highlight" ||
              (!!author &&
                decoded.startsWith(prefix) &&
                decoded.endsWith("]")));
      if (
        valid &&
        (role === "highlight" ||
          !(n.childNodes || []).some((c: any) => c.tagName))
      ) {
        parts.push({
          start: loc.startOffset,
          end: loc.endOffset,
          innerStart: loc.startTag.endOffset,
          innerEnd: loc.endTag.startOffset,
          id: compact ? attrs["data-rmh2"] : attrs["data-rmh-id"] || "",
          role,
          author: author || "RMH",
          note:
            role === "comment"
              ? compact
                ? decodeHTML(compactBody![3])
                : decoded.slice(prefix.length, -1)
              : "",
          legacy,
          format: compact ? 2 : legacy ? 0 : 1,
          separator: compact ? compactBody?.[1] || "" : legacy ? "" : " ",
        });
      }
    }
  });
  parts.sort((a, b) => a.start - b.start);
  const result: Review[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.role === "highlight") {
      const q = parts[i + 1];
      const paired =
        q?.role === "comment" &&
        ((!p.legacy &&
          p.format === q.format &&
          p.end === q.start &&
          p.id === q.id) ||
          (p.legacy && q.legacy && text.slice(p.end, q.start) === " "));
      result.push({
        start: p.start,
        end: paired ? q.end : p.end,
        highlight: p,
        ...(paired ? { comment: q } : {}),
      });
      if (paired) i++;
    } else result.push({ start: p.start, end: p.end, comment: p });
  }
  return {
    items: result,
    selection: {
      containers: Uint32Array.from(containers),
      excluded: Uint32Array.from(excluded),
      formatting: Uint32Array.from(formatting),
    },
  };
}
export function reviews(text: string): Review[] {
  return mayHaveReviews(text) ? analyzeDocument(text).items : [];
}

export function validateSelection(text: string, start: number, end: number) {
  validateAnalyzedSelection(analyzeDocument(text), start, end);
}

function someRange(
  ranges: Uint32Array,
  matches: (a: number, b: number) => boolean,
) {
  for (let i = 0; i < ranges.length; i += 2)
    if (matches(ranges[i], ranges[i + 1])) return true;
  return false;
}
export function validateAnalyzedSelection(
  analysis: DocumentAnalysis,
  start: number,
  end: number,
) {
  const { selection, items } = analysis;
  const intersects = (a: number, b: number) => start < b && end > a;
  if (
    !selection ||
    !someRange(selection.containers, (a, b) => start >= a && end <= b) ||
    someRange(selection.excluded, intersects) ||
    someRange(
      selection.formatting,
      (a, b) => intersects(a, b) && !(start <= a && end >= b),
    ) ||
    items.some((r) => intersects(r.start, r.end))
  )
    throw Error(
      "Choose plain prose or complete inline formatting within one paragraph or table cell.",
    );
}
export function removal(text: string, r: Review, kind: string) {
  const changes: { start: number; end: number; text: string }[] = [];
  if (kind !== "removeHighlight" && r.comment)
    changes.push({ start: r.comment.start, end: r.comment.end, text: "" });
  if (kind !== "removeComment" && r.highlight) {
    changes.push(
      { start: r.highlight.innerEnd, end: r.highlight.end, text: "" },
      { start: r.highlight.start, end: r.highlight.innerStart, text: "" },
    );
  }
  return changes.sort((a, b) => b.start - a.start);
}

/** Explicit migration of recognized v1 occurrences only; never reformat prose. */
export function compactConversion(text: string) {
  return convertReviews(text, reviews(text));
}
export function convertReviews(text: string, items: Review[]) {
  const edits: { start: number; end: number; text: string }[] = [];
  let count = 0,
    reserved = text;
  for (const r of items) {
    if ((r.highlight || r.comment)?.format !== 1) continue;
    const id = compactId(reserved);
    reserved += id;
    count++;
    if (r.highlight)
      edits.push({
        start: r.highlight.start,
        end: r.highlight.innerStart,
        text: `<mark data-rmh2="${id}">`,
      });
    if (r.comment)
      edits.push({
        start: r.comment.start,
        end: r.comment.end,
        text: comment(r.comment.note, r.comment.author, id),
      });
  }
  return { count, edits };
}
