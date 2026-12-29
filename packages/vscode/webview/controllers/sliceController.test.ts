// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { ActionView } from "../../src/objectOntology/actionView";
import type { DiagramArea } from "../../src/objectOntology/diagramAreas";
import type { DiagramSlice } from "../../src/objectOntology/diagramSlice";
import type { UiStrings, WebviewToHostMessage } from "../../src/shared/messages";
import { createSliceController, type SliceController } from "./sliceController";

// Ontology: actionTypes.setDiagramSlice, actionTypes.stepBackSlice, actionTypes.showAreaMap, actionTypes.openArea

const strings = new Proxy({} as UiStrings, { get: (_, key) => String(key) });
const sliceFrom = (...ids: string[]): DiagramSlice => ({ starts: ids.map((id) => ({ id, name: id })), wholeIds: [], partial: {}, linkIds: [], actionIds: ids });

let sent: string[][];
let backButton: HTMLButtonElement;
let mapButton: HTMLButtonElement;
let allButton: HTMLButtonElement;
let controller: SliceController;

/** The host answers at once. */
function post(message: WebviewToHostMessage): void {
  if (message.type === "setSlice") {
    sent.push(message.starts);
    controller.receive(message.starts.length > 0 ? sliceFrom(...message.starts) : undefined);
    controller.refreshChrome(true);
  }
}

beforeEach(() => {
  sent = [];
  [backButton, mapButton, allButton] = [document.createElement("button"), document.createElement("button"), document.createElement("button")];
  controller = createSliceController({ backButton, mapButton, allButton, post });
  controller.install(strings, true);
  controller.refreshChrome(true);
});

describe("slice controller", () => {
  it("REQ-016 setDiagramSlice: starts, adds a start and starts again", () => {
    controller.start("A");
    controller.expand("B");
    controller.expand("B");
    controller.start("C");
    expect(sent).toEqual([["A"], ["A", "B"], ["C"]]);
  });

  it("REQ-016 stepBackSlice: goes back one step at a time, to everything in the end", () => {
    controller.start("A");
    controller.expand("B");
    backButton.click();
    expect(sent.at(-1)).toEqual(["A"]);
    backButton.click();
    expect(sent.at(-1)).toEqual([]);
    expect(controller.current()).toBeUndefined();
  });

  it("REQ-016 stepBackSlice: does nothing without a step to take back", () => {
    expect(controller.back()).toBe(false);
    expect(sent).toEqual([]);
  });

  it("REQ-016 setDiagramSlice: Show all draws everything and forgets the steps", () => {
    controller.start("A");
    controller.expand("B");
    allButton.click();
    expect(sent.at(-1)).toEqual([]);
    expect(controller.back()).toBe(false);
  });

  it("REQ-016 setDiagramSlice: the buttons are there only for a slice in the schema view", () => {
    expect([backButton.hidden, allButton.hidden]).toEqual([true, true]);
    controller.start("A");
    expect([backButton.hidden, allButton.hidden]).toEqual([false, false]);
    controller.refreshChrome(false);
    expect([backButton.hidden, allButton.hidden]).toEqual([true, true]);
  });

  it("REQ-016 setDiagramSlice: does nothing for a document that is no Object Ontology", () => {
    controller.install(strings, false);
    controller.start("A");
    expect(sent).toEqual([]);
  });

  it("REQ-016 setDiagramSlice: starts nothing in the triples view, which lists every action", () => {
    const actions = ["A", "B"].map((id) => ({ id })) as ActionView[];
    controller.start("A");
    controller.refreshChrome(false);
    expect(controller.canStart()).toBe(false);
    controller.start("B");
    expect(sent).toEqual([["A"]]);
    expect(controller.actionsOf(actions)).toEqual(actions);
  });

  it("REQ-016 setDiagramSlice: lists only the actions of the slice, and those it starts from", () => {
    const actions = ["A", "B"].map((id) => ({ id })) as ActionView[];
    expect(controller.actionsOf(actions)).toEqual(actions);
    expect(controller.startActions(actions)).toEqual([]);
    controller.start("B");
    expect(controller.actionsOf(actions)).toEqual([{ id: "B" }]);
    expect(controller.startActions(actions)).toEqual([{ id: "B" }]);
  });

  it("REQ-016 stepBackSlice: keeps the steps when the panel was hidden", () => {
    controller.start("A");
    controller.expand("B");
    const snapshot = controller.snapshot();
    controller = createSliceController({ backButton, mapButton, allButton, post });
    controller.install(strings, true);
    controller.restore(snapshot);
    controller.back();
    expect(sent.at(-1)).toEqual(["A"]);
  });
});

describe("slice controller with a map of areas", () => {
  const area = (name: string): DiagramArea => ({ id: `area:${name}`, name, isRest: false, typeIds: [name], drawnIds: [name], linkIds: [], actionIds: [] });
  const areas = [area("A"), area("B")];
  /** Finds only what these areas and the elements A to C are. */
  function answer(message: WebviewToHostMessage): void {
    if (message.type === "setSlice") {
      sent.push(message.starts);
      const found = areas.find((a) => a.id === message.starts[0]);
      const known = message.starts.filter((id) => ["A", "B", "C"].includes(id));
      controller.receive(found ? { ...sliceFrom(found.id), area: found } : known.length > 0 ? sliceFrom(...known) : undefined);
      controller.refreshChrome(true);
    }
  }
  const isHidden = (): boolean[] => [backButton, mapButton, allButton].map((b) => b.hidden);

  beforeEach(() => {
    controller = createSliceController({ backButton, mapButton, allButton, post: answer });
    controller.install(strings, true);
    controller.setAreas(areas);
    controller.receive(undefined);
    controller.refreshChrome(true);
  });

  it("REQ-017 showAreaMap: starts with the map", () => {
    expect(controller.map()).toEqual(areas);
    expect(controller.layoutNamespace()).toBe("area");
    expect(isHidden()).toEqual([true, true, false]);
  });

  it("REQ-017 openArea, stepBackSlice: goes from the map to an area to one element, and back", () => {
    controller.start("area:A");
    expect([controller.map(), controller.current()?.area?.name, controller.layoutNamespace()]).toEqual([undefined, "A", "area"]);
    controller.start("C");
    expect([controller.current()?.area, controller.layoutNamespace()]).toEqual([undefined, "slice"]);
    controller.back();
    expect(controller.current()?.area?.name).toBe("A");
    controller.back();
    expect(controller.map()).toEqual(areas);
    expect(controller.canGoBack()).toBe(false);
  });

  it("REQ-017 showAreaMap: the map is one step away, also from everything", () => {
    controller.start("C");
    controller.showAll();
    expect([controller.map(), controller.current(), controller.layoutNamespace()]).toEqual([undefined, undefined, "schema"]);
    expect(isHidden()).toEqual([true, false, true]);
    mapButton.click();
    expect(controller.map()).toEqual(areas);
    backButton.click();
    expect(controller.map()).toBeUndefined();
  });

  it("REQ-017 openArea: draws everything when the document has lost the area", () => {
    controller.start("area:Gone");
    expect(controller.current()).toBeUndefined();
    expect(controller.map()).toBeUndefined();
  });

  it("REQ-017 showAreaMap: the drawing survives hiding the panel", () => {
    controller.start("C");
    controller.showAll();
    const other = createSliceController({ backButton, mapButton, allButton, post: answer });
    other.restore(controller.snapshot());
    expect(other.map()).toBeUndefined();
    expect(other.layoutNamespace()).toBe("schema");
  });

  it("REQ-017 showAreaMap: an ontology that got small starts with everything again", () => {
    controller.setAreas(undefined);
    controller.receive(undefined);
    controller.refreshChrome(true);
    expect(controller.map()).toBeUndefined();
    expect(controller.layoutNamespace()).toBe("schema");
    expect(isHidden()).toEqual([true, true, true]);
  });

  it("REQ-017 openPreview: a diagram that gets large while it is open stays as it is until the map is asked for", () => {
    controller = createSliceController({ backButton, mapButton, allButton, post: answer });
    controller.install(strings, true);
    const update = (next: DiagramArea[] | undefined): void => {
      controller.setAreas(next);
      controller.receive(undefined);
      controller.refreshChrome(true);
    };
    update(undefined);
    update(areas);
    expect(controller.map()).toBeUndefined();
    expect(isHidden()).toEqual([true, false, true]);
    mapButton.click();
    update(areas);
    expect(controller.map()).toEqual(areas);
    // Few types for a moment, as while a part of the file is moved.
    update(undefined);
    update(areas);
    expect(controller.map()).toEqual(areas);
  });
});
