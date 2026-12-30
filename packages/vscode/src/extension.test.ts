import { describe, expect, it, vi } from "vitest";
import { activate } from "./extension";
import { t } from "./util/translate";

// Ontology: actionTypes.editFromDiagram

vi.mock("vscode", () => {
  const disposable = { dispose: () => undefined };
  const anything: unknown = new Proxy(function () {}, { get: (_target, key) => (key === "then" ? undefined : anything), apply: () => disposable, construct: () => ({}) });
  return {
    commands: anything,
    languages: anything,
    window: { onDidChangeActiveTextEditor: () => disposable, activeTextEditor: undefined },
    workspace: anything,
    l10n: { t: (message: string, ...args: string[]) => `translated: ${[message, ...args].join("|")}` },
  };
});

// Loaded in the background, and not part of what is tested here.
vi.mock("./language/register", () => ({ registerLanguageFeatures: () => undefined }));

describe("activate", () => {
  it("REQ-020 editFromDiagram: translates the reasons with the translator of VS Code", () => {
    activate({ subscriptions: [] } as unknown as Parameters<typeof activate>[0]);
    expect(t("{0} is not a single value.", "a.b")).toBe("translated: {0} is not a single value.|a.b");
  });
});
