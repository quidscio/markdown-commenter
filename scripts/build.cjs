require("esbuild").buildSync({
  entryPoints: [
    "src/extension.ts",
    "src/annotations.ts",
    "src/actions.ts",
    "src/hoverTargets.ts",
    "src/integration.ts",
  ],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  outdir: "out",
  external: ["vscode"],
});
