import { randomUUID } from "node:crypto";

type Target = {
  uri: string;
  version: number;
  start: number;
  end: number;
  source: string;
};
type Change = { rangeOffset: number; rangeLength: number; text: string };

// Track occurrences, not IDs or the current caret: pasted reviews can share IDs
// and even identical source. An overlapping edit permanently retires the link.
export class HoverTargets {
  private targets = new Map<string, Target>();
  constructor(private limit = 256) {}

  capture(
    uri: string,
    version: number,
    start: number,
    end: number,
    text: string,
  ) {
    const token = randomUUID();
    this.targets.set(token, {
      uri,
      version,
      start,
      end,
      source: text.slice(start, end),
    });
    if (this.targets.size > this.limit)
      this.targets.delete(this.targets.keys().next().value!);
    return token;
  }

  change(uri: string, version: number, changes: readonly Change[]) {
    const ordered = [...changes].sort((a, b) => b.rangeOffset - a.rangeOffset);
    for (const [token, target] of this.targets) {
      if (target.uri !== uri) continue;
      for (const change of ordered) {
        const end = change.rangeOffset + change.rangeLength;
        if (end <= target.start) {
          const delta = change.text.length - change.rangeLength;
          target.start += delta;
          target.end += delta;
        } else if (change.rangeOffset < target.end) {
          this.targets.delete(token);
          break;
        }
      }
      target.version = version;
    }
  }

  resolve(token: string, uri: string, version: number, text: string) {
    const target = this.targets.get(token);
    if (
      !target ||
      target.uri !== uri ||
      target.version !== version ||
      text.slice(target.start, target.end) !== target.source
    )
      return;
    return { start: target.start, end: target.end };
  }

  documentUri(token: string) {
    return this.targets.get(token)?.uri;
  }

  close(uri: string) {
    for (const [token, target] of this.targets)
      if (target.uri === uri) this.targets.delete(token);
  }
}
