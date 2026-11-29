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
export function reviews(text: string): Review[] {
  const ast = tree(text),
    htmlRanges: { start: number; end: number }[] = [];
  walk(ast, (n) => {
    if (n.type === "html")
      htmlRanges.push({
        start: n.position.start.offset,
        end: n.position.end.offset,
      });
  });
  const allowed = (a: number, b: number) =>
    htmlRanges.some((r) => a >= r.start && b <= r.end);
  const fragment: any = parseFragment(text, { sourceCodeLocationInfo: true });
  const parts: Part[] = [];
  function scan(n: any, blocked = false) {
    const loc = n.sourceCodeLocation;
    const attrs = Object.fromEntries(
      (n.attrs || []).map((a: any) => [a.name, a.value]),
    );
    const candidate = ["mark", "span"].includes(n.tagName);
    let owned = false;
    if (
      !blocked &&
      candidate &&
      loc?.startTag &&
      loc?.endTag &&
      allowed(loc.startTag.startOffset, loc.startTag.endOffset) &&
      allowed(loc.endTag.startOffset, loc.endTag.endOffset)
    ) {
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
        owned = true;
      }
    }
    for (const c of n.childNodes || [])
      scan(c, blocked || !!n.tagName || owned);
  }
  scan(fragment);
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
  return result;
}
export function validateSelection(text: string, start: number, end: number) {
  const ast = tree(text);
  let container = false;
  let bad = false;
  const html: any = parseFragment(text, { sourceCodeLocationInfo: true });
  const checkHtml = (n: any) => {
    const l = n.sourceCodeLocation;
    if (
      n.tagName &&
      l &&
      (start === end
        ? start > l.startOffset && start < l.endOffset
        : start < l.endOffset && end > l.startOffset)
    )
      bad = true;
    for (const c of n.childNodes || []) checkHtml(c);
  };
  checkHtml(html);
  walk(ast, (n) => {
    const a = n.position?.start.offset,
      b = n.position?.end.offset;
    if (a === undefined) return;
    if (["paragraph", "tableCell"].includes(n.type) && start >= a && end <= b)
      container = true;
    const intersects =
      start === end ? start > a && start < b : start < b && end > a;
    if (
      intersects &&
      [
        "code",
        "inlineCode",
        "html",
        "image",
        "imageReference",
        "definition",
      ].includes(n.type)
    )
      bad = true;
    if (
      intersects &&
      ["link", "linkReference", "emphasis", "strong", "delete"].includes(
        n.type,
      ) &&
      !(start <= a && end >= b)
    )
      bad = true;
  });
  if (text.length === 0 && start === 0 && end === 0) container = true;
  if (
    !container ||
    bad ||
    reviews(text).some((r) => start < r.end && end > r.start)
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
  const edits: { start: number; end: number; text: string }[] = [];
  let count = 0,
    reserved = text;
  for (const r of reviews(text)) {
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
