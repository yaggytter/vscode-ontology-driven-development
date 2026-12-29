// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { ActionView } from "../../src/objectOntology/actionView";
import type { DiagramSlice } from "../../src/objectOntology/diagramSlice";
import type { UiStrings, WebviewToHostMessage } from "../../src/shared/messages";
import { createSliceController, type SliceController } from "./sliceController";

// Ontology: actionTypes.setDiagramSlice, actionTypes.stepBackSlice

const strings = new Proxy({} as UiStrings, { get: (_, key) => String(key) });
const sliceFrom = (...ids: string[]): DiagramSlice => ({ starts: ids.map((id) => ({ id, name: id })), wholeIds: [], partial: {}, linkIds: [], actionIds: ids });

let sent: string[][];
let backButton: HTMLButtonElement;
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
  [backButton, allButton] = [document.createElement("button"), document.createElement("button")];
  controller = createSliceController({ backButton, allButton, post });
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
    controller = createSliceController({ backButton, allButton, post });
    controller.install(strings, true);
    controller.restore(snapshot);
    controller.back();
    expect(sent.at(-1)).toEqual(["A"]);
  });
});
