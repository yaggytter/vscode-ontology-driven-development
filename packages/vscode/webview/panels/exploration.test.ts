// @vitest-environment happy-dom
// Ontology: actionTypes.setExplorationRoot
// Ontology: actionTypes.expandNode
import { describe, expect, it, vi } from "vitest";
import type { UiStrings } from "../../src/shared/messages";
import type { ExploredNode } from "../graph/exploreTriples";
import { renderConnections, renderExplorationStart } from "./exploration";

const strings = new Proxy(
  { explorationConnectionCount: "{0} links", explorationExpandLabel: "Expand (+{0})", explorationShowMoreLabel: "Show {0} more" } as Partial<UiStrings>,
  {
    get: (target, prop) => (target as Record<string, string>)[prop as string] ?? String(prop),
  },
) as UiStrings;

const NOTHING_DRAWN = { neighbor: () => undefined, collapsedCount: () => 0 };

function node(partial: Partial<ExploredNode>): ExploredNode {
  return {
    id: "http://ex/a",
    label: "a",
    kind: "individual",
    comment: "",
    rows: [],
    rowValueIds: [],
    typeChips: [],
    isRoot: false,
    isExpanded: false,
    hiddenNeighborCount: 0,
    ...partial,
  };
}

function buttonNamed(container: HTMLElement, text: string): HTMLButtonElement {
  const button = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes(text));
  if (!button) {
    throw new Error(`no button "${text}"`);
  }
  return button;
}

describe("renderExplorationStart", () => {
  it("offers SPARQL matches and candidates as roots", () => {
    const container = document.createElement("div");
    const onPickRoot = vi.fn();
    renderExplorationStart(
      container,
      strings,
      {
        query: "",
        candidates: [node({ id: "http://ex/hub", label: "hub", hiddenNeighborCount: 4 })],
        sparqlMatches: [{ id: "http://ex/m", label: "matched" }],
        hasNoInstances: false,
      },
      { onQuery: vi.fn(), onPickRoot },
    );
    expect(container.textContent).toContain("explorationSparqlMatchesLabel");
    expect(container.textContent).toContain("4 links");
    buttonNamed(container, "matched").click();
    buttonNamed(container, "hub").click();
    expect(onPickRoot.mock.calls).toEqual([["http://ex/m"], ["http://ex/hub"]]);
  });

  it("keeps the filter input across renders and reports typing", () => {
    const container = document.createElement("div");
    const onQuery = vi.fn();
    const content = { query: "", candidates: [], sparqlMatches: [], hasNoInstances: false };
    renderExplorationStart(container, strings, content, { onQuery, onPickRoot: vi.fn() });
    const input = container.querySelector("input")!;
    input.value = "hu";
    input.dispatchEvent(new Event("input"));
    renderExplorationStart(container, strings, { ...content, query: "hu" }, { onQuery, onPickRoot: vi.fn() });
    expect(container.querySelector("input")).toBe(input);
    expect(onQuery).toHaveBeenCalledWith("hu");
    expect(container.textContent).toContain("explorationNoCandidates");
  });

  it("explains when an Object Ontology has no example objects", () => {
    const container = document.createElement("div");
    renderExplorationStart(
      container,
      strings,
      { query: "", candidates: [], sparqlMatches: [], hasNoInstances: true },
      { onQuery: vi.fn(), onPickRoot: vi.fn() },
    );
    expect(container.textContent).toContain("explorationNoInstances");
  });
});

describe("renderConnections", () => {
  it("lists types, values and connections, and makes them roots", () => {
    const container = document.createElement("div");
    const callbacks = { onPickRoot: vi.fn(), onExpand: vi.fn(), onRevealInSource: vi.fn() };
    renderConnections(
      container,
      strings,
      node({ typeChips: [{ id: "http://ex/Person", label: "Person", explorable: true }], rows: ["name: <b>Alice</b>"], hiddenNeighborCount: 2 }),
      [{ direction: "out", predicateLabel: "knows", groupId: "g", items: [{ id: "http://ex/b", label: "b" }] }],
      callbacks,
      NOTHING_DRAWN,
    );
    expect(container.textContent).toContain("name: <b>Alice</b>");
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("→ knows (1)");
    buttonNamed(container, "Person").click();
    buttonNamed(container, "Expand (+2)").click();
    buttonNamed(container, "revealInSource").click();
    expect(callbacks.onPickRoot).toHaveBeenCalledWith("http://ex/Person");
    expect(callbacks.onExpand).toHaveBeenCalledWith("http://ex/a");
    expect(callbacks.onRevealInSource).toHaveBeenCalledWith("http://ex/a");
  });

  it("offers no expand button once nothing is hidden", () => {
    const container = document.createElement("div");
    renderConnections(
      container,
      strings,
      node({ isRoot: true }),
      [],
      { onPickRoot: vi.fn(), onExpand: vi.fn(), onRevealInSource: vi.fn() },
      NOTHING_DRAWN,
    );
    expect(container.textContent).not.toContain("Expand");
    expect(container.textContent).not.toContain("explorationMakeRootLabel");
  });

  it("REQ-015 expandNode: expands a drawn neighbor and a collapsed group from the list, for keyboard users", () => {
    const container = document.createElement("div");
    const callbacks = { onPickRoot: vi.fn(), onExpand: vi.fn(), onRevealInSource: vi.fn() };
    renderConnections(
      container,
      strings,
      node({ isRoot: true }),
      [
        {
          direction: "out",
          predicateLabel: "knows",
          groupId: "group:out|knows|a",
          items: [
            { id: "http://ex/b", label: "b" },
            { id: "http://ex/c", label: "c" },
          ],
        },
      ],
      callbacks,
      {
        neighbor: (id) => (id === "http://ex/b" ? { hiddenNeighborCount: 3, isExpanded: false } : undefined),
        collapsedCount: (id) => (id === "group:out|knows|a" ? 12 : 0),
      },
    );
    buttonNamed(container, "Expand (+3)").click();
    buttonNamed(container, "Show 12 more").click();
    expect(callbacks.onExpand.mock.calls).toEqual([["http://ex/b"], ["group:out|knows|a"]]);
    // c is not drawn, so it can only become the root.
    expect(container.querySelectorAll("button").length).toBe(5);
  });

  it("shows a type the exploration cannot draw as text, not a button", () => {
    const container = document.createElement("div");
    renderConnections(
      container,
      strings,
      node({ typeChips: [{ id: "http://www.w3.org/2004/02/skos/core#Concept", label: "skos:Concept", explorable: false }] }),
      [],
      { onPickRoot: vi.fn(), onExpand: vi.fn(), onRevealInSource: vi.fn() },
      NOTHING_DRAWN,
    );
    expect(container.textContent).toContain("skos:Concept");
    expect(Array.from(container.querySelectorAll("button")).some((b) => b.textContent === "skos:Concept")).toBe(false);
  });
});
