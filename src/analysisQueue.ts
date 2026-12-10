import { Worker } from "node:worker_threads";
import type { TextDocument } from "vscode";
import { DocumentAnalysis, mayHaveReviews } from "./annotations";

export class Superseded extends Error {
  constructor() {
    super("Document changed; retry the review action.");
  }
}
type Job = {
  doc: TextDocument;
  version: number;
  trigger: string;
  full: boolean;
  promise: Promise<DocumentAnalysis>;
  resolve: (value: DocumentAnalysis) => void;
  reject: (error: Error) => void;
  cancelled: boolean;
  startedAt: number;
};
type Reply =
  | { analysis: DocumentAnalysis; parseMs: number }
  | { error: string };
type Report = (
  job: Job,
  mode: "worker" | "scan",
  result: DocumentAnalysis | Error,
  ms: number,
  stale: boolean,
) => void;

// One running parse for the host and at most one pending version per document.
// Read the document only when dispatching: queued snapshots never accumulate.
export class AnalysisQueue {
  private pending = new Map<TextDocument, Job>();
  private cache = new WeakMap<
    TextDocument,
    { version: number; analysis: DocumentAnalysis }
  >();
  private active?: Job;
  private worker?: Worker;
  private disposed = false;
  constructor(
    private workerPath: string,
    private report: Report,
  ) {}

  request(
    doc: TextDocument,
    trigger: string,
    full = false,
  ): Promise<DocumentAnalysis> {
    if (this.disposed || doc.isClosed) return Promise.reject(new Superseded());
    const version = doc.version;
    const cached = this.cache.get(doc);
    if (cached?.version === version && (!full || cached.analysis.selection))
      return Promise.resolve(cached.analysis);
    this.invalidate(doc);
    if (this.active?.doc === doc && !this.active.cancelled)
      return this.active.promise;
    const waiting = this.pending.get(doc);
    if (waiting) {
      waiting.full ||= full;
      return waiting.promise;
    }
    let resolve!: Job["resolve"], reject!: Job["reject"];
    const promise = new Promise<DocumentAnalysis>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    this.pending.set(doc, {
      doc,
      version,
      trigger,
      full,
      promise,
      resolve,
      reject,
      cancelled: false,
      startedAt: 0,
    });
    this.dispatch();
    return promise;
  }

  invalidate(doc: TextDocument, force = false) {
    const cached = this.cache.get(doc);
    if (force || cached?.version !== doc.version) this.cache.delete(doc);
    const queued = this.pending.get(doc);
    if (queued && (force || queued.version !== doc.version)) {
      this.pending.delete(doc);
      queued.reject(new Superseded());
    }
    const active = this.active;
    if (
      active?.doc === doc &&
      (force || active.version !== doc.version) &&
      !active.cancelled
    ) {
      active.cancelled = true;
      active.reject(new Superseded());
    }
  }

  private finish(
    job: Job,
    mode: "worker" | "scan",
    result: DocumentAnalysis | Error,
    ms: number,
  ) {
    const stale =
      job.cancelled || job.doc.isClosed || job.doc.version !== job.version;
    this.report(job, mode, result, ms, stale);
    if (stale) job.reject(new Superseded());
    else if (result instanceof Error) job.reject(result);
    else {
      this.cache.set(job.doc, { version: job.version, analysis: result });
      job.resolve(result);
    }
  }

  private getWorker() {
    if (this.worker) return this.worker;
    const worker = new Worker(this.workerPath, { execArgv: [] });
    this.worker = worker;
    worker.on("message", (reply: Reply) => {
      if (this.worker !== worker || !this.active) return;
      const job = this.active;
      this.active = undefined;
      if ("error" in reply)
        this.finish(job, "worker", new Error(reply.error), 0);
      else this.finish(job, "worker", reply.analysis, reply.parseMs);
      this.dispatch();
    });
    const failed = (error: Error) => {
      if (this.worker !== worker) return;
      this.worker = undefined;
      const job = this.active;
      this.active = undefined;
      if (job) this.finish(job, "worker", new Error(error.message), 0);
      this.dispatch();
    };
    worker.on("error", failed);
    worker.on("exit", (code) =>
      failed(new Error(`Parser worker exited with code ${code}`)),
    );
    return worker;
  }

  private dispatch() {
    while (!this.active && !this.disposed && this.pending.size) {
      const job = this.pending.values().next().value!;
      this.pending.delete(job.doc);
      if (job.doc.isClosed || job.doc.version !== job.version) {
        job.reject(new Superseded());
        continue;
      }
      try {
        job.startedAt = Date.now();
        const start = performance.now();
        const text = job.doc.getText();
        if (!job.full && !mayHaveReviews(text)) {
          this.finish(job, "scan", { items: [] }, performance.now() - start);
          continue;
        }
        this.active = job;
        this.getWorker().postMessage(text);
      } catch (error) {
        this.active = undefined;
        this.finish(job, "worker", new Error(String(error)), 0);
      }
    }
  }

  dispose() {
    this.disposed = true;
    for (const job of this.pending.values()) job.reject(new Superseded());
    this.pending.clear();
    this.active?.reject(new Superseded());
    this.active = undefined;
    const worker = this.worker;
    this.worker = undefined;
    if (worker) void worker.terminate();
  }
}
