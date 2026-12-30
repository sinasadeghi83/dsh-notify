import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const clientPath = join(here, "..", "lib", "client.js");
const packagePath = join(here, "..", "package.json");

let loadCounter = 0;

async function loadClientModule() {
  let definition;
  globalThis.window = {
    __ModuleLoader__: {
      load(value) {
        definition = value;
      },
    },
  };
  const url = pathToFileURL(clientPath).href + "?test=" + String(++loadCounter);
  await import(url);
  assert.ok(definition, "client.js must register a module with __ModuleLoader__");
  assert.equal(definition.id, "dsh-notify");
  return definition.factory(() => {
    throw new Error("unexpected require call");
  });
}

test("normalizeSettings keeps only known boolean flags", async () => {
  const mod = await loadClientModule();
  const { normalizeSettings } = mod.__test;

  assert.deepEqual(normalizeSettings(null), {
    enabled: true,
    sound: true,
    desktop: true,
    backgroundOnly: false,
    desktopWhenFocused: false,
  });
  assert.deepEqual(normalizeSettings({ sound: false, desktop: false, extra: true, enabled: "no" }), {
    enabled: true,
    sound: false,
    desktop: false,
    backgroundOnly: false,
    desktopWhenFocused: false,
  });
  assert.deepEqual(normalizeSettings([]), {
    enabled: true,
    sound: true,
    desktop: true,
    backgroundOnly: false,
    desktopWhenFocused: false,
  });
});

test("oneLine flattens whitespace and truncates with an ellipsis", async () => {
  const { oneLine } = (await loadClientModule()).__test;
  assert.equal(oneLine("  hello\n\tworld  ", 40), "hello world");
  assert.equal(oneLine("abcdef", 4), "abc…");
  assert.equal(oneLine(undefined, 10), "");
});

test("action labels cover approval, questions, plan review, and fallback", async () => {
  const { actionLabel } = (await loadClientModule()).__test;
  assert.equal(actionLabel({ kind: "approval" }), "Approval required");
  assert.equal(actionLabel({ kind: "question" }), "Your input is needed");
  assert.equal(actionLabel({ kind: "plan-review" }), "Plan review needed");
  assert.equal(actionLabel({ kind: "other" }), "Action needed");
  assert.equal(actionLabel(undefined), "Action needed");
});

test("action bodies identify the waiting work", async () => {
  const { formatActionBody } = (await loadClientModule()).__test;

  assert.match(formatActionBody({ kind: "approval", toolName: "bash" }), /Approval required.*bash/);
  assert.match(
    formatActionBody({ kind: "approval", toolName: "bash", reason: "  Run the test suite  " }),
    /Approval required — Run the test suite/,
  );
  assert.match(
    formatActionBody({ kind: "question", questions: [{ question: "Which branch should I use?" }] }),
    /Your input is needed — Which branch should I use\?/,
  );
  assert.match(
    formatActionBody({ kind: "plan-review", questions: [{ header: "Ship it" }] }),
    /Plan review needed — Ship it/,
  );
  assert.equal(formatActionBody(undefined), "The agent is waiting for you.");
  assert.match(formatActionBody({ kind: "unknown" }), /Action needed/);
});

test("formatEvent uses the session display title and the right body", async () => {
  const { formatEvent } = (await loadClientModule()).__test;
  const done = formatEvent("done", "s1", { displayTitle: "Fix the parser" }, undefined);
  assert.equal(done.title, "DSH · Fix the parser");
  assert.equal(done.body, "Response complete.");

  const action = formatEvent("action", "s1", { title: "Fallback title" }, {
    kind: "question",
    key: "q1",
    questions: [{ question: "Continue?" }],
  });
  assert.equal(action.title, "DSH · Fallback title");
  assert.equal(action.pendingKind, "question");
  assert.match(action.body, /Continue\?/);

  const fallback = formatEvent("done", "session-42", undefined, undefined);
  assert.equal(fallback.title, "DSH · session-42");
});

test("statusSignature normalizes running and pending identity", async () => {
  const { statusSignature } = (await loadClientModule()).__test;
  assert.deepEqual(statusSignature({ running: true, pendingInteraction: undefined }), {
    running: true,
    pendingKey: null,
  });
  assert.deepEqual(statusSignature({ running: undefined, pendingInteraction: undefined }), {
    running: undefined,
    pendingKey: null,
  });
  assert.deepEqual(statusSignature({ running: undefined, pendingInteraction: { kind: "approval", key: "a1" } }), {
    running: undefined,
    pendingKey: "approval:a1",
  });
  assert.deepEqual(statusSignature({ running: false, pendingInteraction: { kind: "question", key: 7 } }), {
    running: false,
    pendingKey: "question:7",
  });
});

test("diffStatus reports one action when a request appears or changes", async () => {
  const { diffStatus } = (await loadClientModule()).__test;

  assert.deepEqual(diffStatus({ running: true, pendingKey: null }, { running: true }), []);
  assert.deepEqual(diffStatus({ running: true, pendingKey: null }, { running: undefined }), []);
  assert.deepEqual(diffStatus({ running: true, pendingKey: null }, { running: false }), ["done"]);
  assert.deepEqual(diffStatus({ running: false, pendingKey: null }, { running: false }), []);
  assert.deepEqual(
    diffStatus({ running: true, pendingKey: null }, { running: true, pendingInteraction: { kind: "approval", key: "a1" } }),
    ["action"],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: "approval:a1" },
      { running: true, pendingInteraction: { kind: "approval", key: "a2" } },
    ),
    ["action"],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: "approval:a1" },
      { running: true, pendingInteraction: { kind: "approval", key: "a1" } },
    ),
    [],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: null },
      { running: false, pendingInteraction: { kind: "question", key: "q1" } },
    ),
    ["action"],
  );
  assert.deepEqual(
    diffStatus(
      { running: true, pendingKey: "approval:a1" },
      { running: false, pendingInteraction: { kind: "approval", key: "a1" } },
    ),
    [],
  );
});

test("subagent summaries are suppressed from notifications", async () => {
  const { isSubagentSummary } = (await loadClientModule()).__test;
  assert.equal(isSubagentSummary({ origin: "subagent" }), true);
  assert.equal(isSubagentSummary({ parentId: "parent" }), true);
  assert.equal(isSubagentSummary({ origin: "main" }), false);
  assert.equal(isSubagentSummary(undefined), false);
});

test("the bundle exposes a Cordis apply and inject list", async () => {
  const mod = await loadClientModule();
  assert.equal(typeof mod.apply, "function");
  assert.deepEqual(mod.inject, ["uiSession", "uiSession:sessionStatus", "sessions", "uiWorkspace"]);
});

test("package manifest declares ui-session-status client inject and engines.dsh", () => {
  const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
  assert.ok(pkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-session-status"));
  assert.ok(pkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-session"));
  assert.ok(pkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-client-ui-workspace"));
  assert.ok(pkg.dsh?.client?.inject?.includes("@deepseek-ai/dsh-api-session-controller"));
  assert.equal(pkg.dsh?.engines, undefined);
  assert.equal(typeof pkg.engines?.dsh, "string");
});

test("apply only reads services declared in inject and cleans up on dispose", async () => {
  const mod = await loadClientModule();
  const declared = new Set(mod.inject);
  let unsubscribed = false;
  let disposed;

  const listeners = new Set();
  const statusSource = {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        unsubscribed = true;
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return new Map();
    },
  };

  const uiSessionProxy = new Proxy({}, {
    get(_target, prop) {
      if (prop === "sessionStatus") {
        if (!declared.has("uiSession:sessionStatus")) {
          throw new Error('cannot get property "uiSession:sessionStatus" without inject');
        }
        return statusSource;
      }
      return undefined;
    },
  });

  const ctx = new Proxy({
    effect(fn) {
      disposed = fn();
    },
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (!declared.has(String(prop))) {
        throw new Error('cannot get property "' + String(prop) + '" without inject');
      }
      if (prop === "uiSession") return uiSessionProxy;
      if (prop === "sessions") return { list: { getSnapshot: () => ({ ids: [], byId: {} }) } };
      if (prop === "uiWorkspace") return { openSession() {} };
      return undefined;
    },
  });

  const prevDocument = globalThis.document;
  globalThis.document = {
    documentElement: { dataset: {} },
    addEventListener() {},
    removeEventListener() {},
  };
  try {
    mod.apply(ctx);
    assert.equal(globalThis.document.documentElement.dataset.dshNotify, "ready");
    assert.equal(typeof globalThis.window.__dshNotify?.test, "function");
    assert.equal(typeof disposed, "function");
    disposed();
    assert.equal(unsubscribed, true);
    assert.equal(globalThis.document.documentElement.dataset.dshNotify, undefined);
    assert.equal(globalThis.window.__dshNotify, undefined);
  } finally {
    globalThis.document = prevDocument;
  }
});
