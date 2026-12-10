require("esbuild").buildSync({
  entryPoints: [
    "src/extension.ts",
    "src/parseWorker.ts",
    "src/annotations.ts",
    "src/actions.ts",
    "src/hoverTargets.ts",
    "src/integration.ts",
  ],
  bundle: true,
  platform: "node",
  target: "node22",
  define: {
    MARKDOWN_REVIEW_BUILD_DATE: JSON.stringify(
      new Date().toISOString().slice(0, 10),
    ),
  },
  format: "cjs",
  outdir: "out",
  external: ["vscode"],
});
