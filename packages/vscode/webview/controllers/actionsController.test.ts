// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { ActionView } from "../../src/objectOntology/actionView";
import type { UiStrings } from "../../src/shared/messages";
import { createActionsController } from "./actionsController";

// Ontology: actionTypes.setDiagramSlice

const strings = new Proxy({} as UiStrings, { get: (_, key) => String(key) });
const ACTION: ActionView = { id: "urn:x#action/close", apiName: "close", name: "Close", parameters: [], rules: [], validations: [], sideEffects: [], affectedTypeIds: [], effects: [], conditions: [] };

describe("actions controller", () => {
  it("REQ-016 setDiagramSlice: closes the panel and keeps the keyboard focus on its button in the toolbar", () => {
    const [toggleButton, mount, onShowOnly] = [document.createElement("button"), document.createElement("div"), vi.fn()];
    document.body.append(toggleButton, mount);
    const controller = createActionsController({ toggleButton, mount, getCy: () => undefined, post: vi.fn(), onOpen: vi.fn(), onShowOnly });
    controller.install(strings, true);
    controller.update([ACTION], true);
    toggleButton.click();
    mount.querySelector<HTMLButtonElement>(".action-item-header")?.click();
    const button = Array.from(mount.querySelectorAll("button")).find((b) => b.textContent === "sliceStartLabel");
    button?.focus();
    button?.click();
    expect(onShowOnly).toHaveBeenCalledWith(ACTION.id);
    expect(toggleButton.getAttribute("aria-pressed")).toBe("false");
    expect(document.activeElement).toBe(toggleButton);
  });
});
