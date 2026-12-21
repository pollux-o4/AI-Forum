/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies break hexagonal layering (ADR-0008).",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-orphans",
      severity: "error",
      comment: "Unused files should be removed or wired into the module graph.",
      from: {
        orphan: true,
        pathNot: ["(^|/)\\.[^/]+\\.(js|cjs|mjs|ts|json)$", "\\.d\\.ts$", "\\.test\\.(ts|tsx)$"],
      },
      to: {},
    },
    {
      name: "protocol-is-pure-core",
      severity: "error",
      comment: "Protocol core must not depend on adapters or UI/rendering libraries (ADR-0008).",
      from: { path: "^src/protocol/" },
      to: {
        path: [
          "^src/(stage|sync|hud|qa)/",
          "^node_modules/(react|react-dom|pixi\\.js|motion|@base-ui)/",
        ],
      },
    },
    {
      name: "stage-is-isolated-renderer-adapter",
      severity: "error",
      comment: "PixiJS 2D stage adapter must stay isolated from React, UI, and sync (ADR-0008).",
      from: { path: "^src/stage/" },
      to: {
        path: ["^node_modules/(react|react-dom|motion|@base-ui)/", "^src/(hud|qa|sync)/"],
      },
    },
    {
      name: "sync-is-isolated-network-adapter",
      severity: "error",
      comment: "Sync adapter must not depend on PixiJS, React, stage, or UI layers (ADR-0008).",
      from: { path: "^src/sync/" },
      to: {
        path: ["^node_modules/(react|react-dom|pixi\\.js)/", "^src/(stage|hud|qa)/"],
      },
    },
    {
      name: "hud-is-isolated-ui-adapter",
      severity: "error",
      comment: "HUD adapter must wire through App composition root, not import sibling adapters.",
      from: { path: "^src/hud/" },
      to: { path: ["^node_modules/pixi\\.js/", "^src/(stage|qa|sync)/"] },
    },
    {
      name: "qa-is-isolated-ui-adapter",
      severity: "error",
      comment: "Q&A adapter must wire through App composition root, not import sibling adapters.",
      from: { path: "^src/qa/" },
      to: { path: ["^node_modules/pixi\\.js/", "^src/(stage|hud|sync)/"] },
    },
  ],
  options: {
    doNotFollow: {
      path: "node_modules",
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: "tsconfig.app.json",
    },
  },
};
