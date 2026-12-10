import { parentPort } from "node:worker_threads";
import { analyzeDocument } from "./annotations";

const port = parentPort!;
port.on("message", (text: string) => {
  try {
    const start = performance.now();
    const analysis = analyzeDocument(text);
    const { containers, excluded, formatting } = analysis.selection;
    port.postMessage({ analysis, parseMs: performance.now() - start }, [
      containers.buffer,
      excluded.buffer,
      formatting.buffer,
    ]);
  } catch (error) {
    port.postMessage({
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
