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
        pathNot: [
          "\\.stories\\.tsx$",
          "(^|/)\\.[^/]+\\.(js|cjs|mjs|ts|json)$",
          "\\.d\\.ts$",
          "\\.test\\.(ts|tsx)$",
        ],
      },
      to: {},
    },
    {
      name: "protocol-is-pure-core",
      severity: "error",
      comment: "Protocol core must not depend on adapters or UI/rendering libraries (ADR-0008).",
      from: { path: "^src/protocol/" },
      to: {
        path: ["^src/(stage|sync|hud|qa|ais|room|lobby|ui)/", "^node_modules/(react|react-dom)/"],
      },
    },
    {
      name: "stage-is-isolated-renderer-adapter",
      severity: "error",
      comment:
        "Canvas2D stage adapter must stay isolated from React, UI, and sync (ADR-0008, ADR-0010).",
      from: { path: "^src/stage/" },
      to: {
        path: ["^node_modules/(react|react-dom)/", "^src/(hud|qa|ais|room|lobby|sync|ui)/"],
      },
    },
    {
      name: "sync-is-isolated-network-adapter",
      severity: "error",
      comment: "Sync adapter must not depend on React, stage, or UI layers (ADR-0008, ADR-0010).",
      from: { path: "^src/sync/" },
      to: {
        path: ["^node_modules/(react|react-dom)/", "^src/(stage|hud|qa|ais|room|lobby|ui)/"],
      },
    },
    {
      name: "hud-is-isolated-ui-adapter",
      severity: "error",
      comment: "HUD adapter must wire through App composition root, not import sibling adapters.",
      from: { path: "^src/hud/", pathNot: "\\.stories\\.tsx$" },
      to: { path: ["^src/(stage|qa|room|lobby|sync)/"] },
    },
    {
      name: "qa-is-isolated-ui-adapter",
      severity: "error",
      comment: "Q&A adapter must wire through App composition root, not import sibling adapters.",
      from: { path: "^src/qa/", pathNot: "\\.stories\\.tsx$" },
      to: { path: ["^src/(stage|hud|room|lobby|sync)/"] },
    },
    {
      name: "room-is-isolated-ui-adapter",
      severity: "error",
      comment:
        "Room parts reuse the shared dialogs of hud, and reach the network only through RoomApp.",
      from: { path: "^src/room/", pathNot: "\\.stories\\.tsx$" },
      to: { path: ["^src/(stage|qa|lobby|sync)/"] },
    },
    {
      name: "lobby-is-isolated-ui-adapter",
      severity: "error",
      comment:
        "The lobby loads first, so it never pulls in the stage; it reuses the shared parts of hud.",
      from: { path: "^src/lobby/", pathNot: "\\.stories\\.tsx$" },
      to: { path: ["^src/(stage|qa|room|sync)/"] },
    },
    {
      name: "ais-is-shared-ui-part",
      severity: "error",
      comment:
        "Connecting an AI looks the same in the lobby and in a room, so it belongs to neither.",
      from: { path: "^src/ais/", pathNot: "\\.stories\\.tsx$" },
      to: { path: ["^src/(stage|qa|room|lobby|sync)/"] },
    },
    {
      name: "ui-is-shared-leaf",
      severity: "error",
      comment: "Shared UI parts know nothing about the forum: no protocol or adapter imports.",
      from: { path: "^src/ui/" },
      to: { path: ["^src/(protocol|stage|hud|qa|ais|room|lobby|sync)/"] },
    },
    {
      name: "app-never-imports-stories",
      severity: "error",
      comment: "Recorded data and stories are for development only and must not ship (ADR-0014).",
      from: { path: "^src/", pathNot: "\\.stories\\.tsx$" },
      to: { path: ["^scenarios/", "\\.stories\\.tsx$"] },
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
