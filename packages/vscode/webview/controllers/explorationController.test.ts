// @vitest-environment happy-dom
// Ontology: actionTypes.setExplorationRoot
// Ontology: actionTypes.expandNode
// Ontology: actionTypes.stepBackExploration
import { describe, expect, it, vi } from "vitest";
import type { UiStrings, ViewMode } from "../../src/shared/messages";
import type { OntologyGraph } from "../../src/rdf/graphModel";
import { createExplorationController } from "./explorationController";

const strings = new Proxy({ explorationExpandLabel: "Expand (+{0})", explorationShowMoreLabel: "Show {0} more" } as Partial<UiStrings>, {
  get: (target, prop) => (target as Record<string, string>)[prop as string] ?? String(prop),
}) as UiStrings;

const EX = "http://ex/";

/** a — b — c, so expanding b reveals c. */
const GRAPH: OntologyGraph = {
  nodes: ["a", "b", "c"].map((id) => ({ id: `${EX}${id}`, kind: "individual" as const, label: id, isBlankNode: false })),
  edges: [
    { id: "e1", source: `${EX}a`, target: `${EX}b`, predicate: `${EX}p`, predicateLabel: "p" },
    { id: "e2", source: `${EX}b`, target: `${EX}c`, predicate: `${EX}p`, predicateLabel: "p" },
  ],
};

function setup({ isListVisible = true } = {}) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K) => document.body.appendChild(document.createElement(tag));
  const elements = {
    modeGroup: make("div"),
    exploreButton: make("button"),
    allButton: make("button"),
    backButton: make("button"),
    startButton: make("button"),
    schemaToggle: make("label"),
    schemaCheckbox: make("input"),
    schemaLabel: make("span"),
    startOverlay: make("div"),
    connections: make("div"),
  };
  const view: ViewMode = "triples";
  const onExplorationChange = vi.fn();
  const focusCanvas = vi.fn();
  const controller = createExplorationController({
    elements,
    getRenderedView: () => view,
    getSparqlMatchIris: () => [],
    onModeChange: vi.fn(),
    onExplorationChange,
    onRevealInSource: vi.fn(),
    isListVisible: () => isListVisible,
    focusCanvas,
  });
  controller.install(strings);
  controller.setGraph(GRAPH, false);
  controller.refreshChrome();
  return { controller, elements, onExplorationChange, focusCanvas };
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.startsWith(text));
  if (!found) {
    throw new Error(`no button "${text}"`);
  }
  return found;
}

describe("explorationController", () => {
  it("REQ-015 setExplorationRoot: starts from a root picked in the start list and selects it", () => {
    const { controller, elements } = setup();
    expect(elements.startOverlay.hidden).toBe(false);
    button(elements.startOverlay, "a").click();
    expect(controller.view().nodes.map((n) => n.id).sort()).toEqual([`${EX}a`, `${EX}b`]);
    expect(controller.selectedId()).toBe(`${EX}a`);
    expect(elements.startOverlay.hidden).toBe(true);
  });

  it("REQ-015 expandNode: expands a neighbor with the keyboard from the connections list", () => {
    const { controller, elements } = setup();
    controller.pickRoot(`${EX}a`);
    button(elements.connections, "Expand (+1)").click();
    expect(controller.view().nodes.map((n) => n.id).sort()).toEqual([`${EX}a`, `${EX}b`, `${EX}c`]);
    expect(controller.selectedId()).toBe(`${EX}b`);
    expect(elements.backButton.disabled).toBe(false);
  });

  it("keeps keyboard focus in the connections list after expanding from it", () => {
    const { elements } = setup();
    button(elements.startOverlay, "a").click();
    button(elements.connections, "Expand (+1)").click();
    expect(document.activeElement?.classList.contains("exploration-title")).toBe(true);
    expect(elements.connections.contains(document.activeElement)).toBe(true);
  });

  it("NFR-003 setExplorationRoot: moves focus to the diagram, not into a closed Inspector", () => {
    const { controller, elements, focusCanvas } = setup({ isListVisible: false });
    button(elements.startOverlay, "a").click();
    expect(controller.selectedId()).toBe(`${EX}a`);
    expect(focusCanvas).toHaveBeenCalledOnce();
    expect(elements.connections.contains(document.activeElement)).toBe(false);
  });

  it("REQ-015 expandNode: adds no Back step for the root or a node with nothing hidden", () => {
    const { controller, onExplorationChange } = setup();
    controller.pickRoot(`${EX}b`);
    onExplorationChange.mockClear();
    controller.expand(`${EX}b`);
    controller.expand(`${EX}c`);
    expect(onExplorationChange).not.toHaveBeenCalled();
  });

  it("REQ-015 stepBackExploration: Back undoes the last expansion", () => {
    const { controller, elements } = setup();
    controller.pickRoot(`${EX}a`);
    controller.expand(`${EX}b`);
    elements.backButton.click();
    expect(controller.view().nodes).toHaveLength(2);
  });

  it("REQ-015 setExplorationRoot: roots the toolbar search hit when it can be explored", () => {
    const { controller } = setup();
    controller.rootFromSearch([`${EX}missing`, `${EX}b`], "b");
    expect(controller.view().nodes.find((n) => n.isRoot)?.id).toBe(`${EX}b`);
  });

  it("REQ-015 setExplorationRoot: rejects a search hit that cannot be explored and lists matches instead", () => {
    const { controller, elements, onExplorationChange } = setup();
    controller.pickRoot(`${EX}a`);
    onExplorationChange.mockClear();
    controller.rootFromSearch([`${EX}Vocabulary`], "c");
    expect(onExplorationChange).not.toHaveBeenCalled();
    expect(elements.startOverlay.hidden).toBe(false);
    expect(elements.startOverlay.querySelector("input")?.value).toBe("c");
  });

  it("opens the start list over a drawing without changing it", () => {
    const { controller, elements, onExplorationChange } = setup();
    controller.pickRoot(`${EX}a`);
    onExplorationChange.mockClear();
    elements.startButton.click();
    expect(elements.startOverlay.hidden).toBe(false);
    expect(onExplorationChange).not.toHaveBeenCalled();
    expect(controller.closeStart()).toBe(true);
    expect(elements.startOverlay.hidden).toBe(true);
  });
});
