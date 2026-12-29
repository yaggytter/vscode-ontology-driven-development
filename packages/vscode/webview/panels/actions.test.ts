// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createActionsPanel, renderActionDetails } from "./actions";
import { renderLegend } from "./legend";
import type { UiStrings } from "../../src/shared/messages";
import type { ActionView } from "../../src/objectOntology/actionView";
import type { SchemaModel } from "../../src/rdf/schemaModel";

// Ontology: actionTypes.selectElement

const strings = new Proxy({ actionRequiredLabel: "required" } as Partial<UiStrings>, {
  get: (target, prop) => (target as Record<string, string>)[prop as string] ?? String(prop),
}) as UiStrings;

const ACTION: ActionView = {
  id: "urn:x#action/markServed",
  apiName: "markServed",
  name: "Mark order served",
  description: "Close out an order.",
  parameters: [{ id: "order", name: "order", type: "Order", required: true, objectTypeId: "urn:x#Order", objectTypeName: "Order" }],
  rules: ["modifyObject Order · set: status = served"],
  validations: ["<img src=x onerror=alert(1)>"],
  sideEffects: [],
  affectedTypeIds: ["urn:x#Order"],
  effects: [{ op: "modifyObject", target: "Order", values: "status = served" }],
  conditions: [{ description: "<img src=x onerror=alert(1)>" }],
};

describe("renderActionDetails", () => {
  it("lists parameters, effects and validations as text", () => {
    const el = renderActionDetails(ACTION, strings);
    expect(el.textContent).toContain("order: Order (required)");
    expect(el.textContent).toContain("modifyObject Order · set: status = served");
    // Document content is rendered as text, never parsed as markup.
    expect(el.querySelector("img")).toBeNull();
    expect(el.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("omits empty sections", () => {
    const el = renderActionDetails(ACTION, strings);
    expect(el.textContent).not.toContain("actionSideEffectsLabel");
    expect(el.textContent).not.toContain("actionTriggerLabel");
  });

  it("REQ-007 selectElement: shows the trigger of an action that a user does not run", () => {
    const el = renderActionDetails({ ...ACTION, trigger: "schedule · Every minute" }, strings);
    expect(el.textContent).toContain("actionTriggerLabel");
    expect(el.textContent).toContain("schedule · Every minute");
  });

  it("REQ-009 selectElement: shows the callers, and says when the action is not an agent tool", () => {
    expect(renderActionDetails(ACTION, strings).textContent).not.toContain("actionCallersLabel");
    const system = renderActionDetails({ ...ACTION, callers: ["system"] }, strings).textContent;
    expect(system).toContain("actionCallersLabel");
    expect(system).toContain("system");
    expect(system).toContain("actionNotAgentTool");
    const both = renderActionDetails({ ...ACTION, callers: ["user", "agent"] }, strings).textContent;
    expect(both).toContain("user, agent");
    expect(both).not.toContain("actionNotAgentTool");
  });
});

describe("renderActionDetails: the person who acts", () => {
  it("REQ-045 selectElement: says that the server fills the parameter", () => {
    const parameter = { id: "requestedBy", name: "requestedBy", type: "Member", required: true };
    const text = (isActor?: true): string => renderActionDetails({ ...ACTION, parameters: [{ ...parameter, isActor }] }, strings).textContent ?? "";
    expect(text(true)).toContain("requestedBy: Member (actionActorLabel)");
    expect(text()).toContain("requestedBy: Member (required)");
  });
});

describe("renderActionDetails: undoing and approval", () => {
  const text = (extra: Partial<ActionView>): string => renderActionDetails({ ...ACTION, ...extra }, strings).textContent ?? "";

  it("REQ-044 selectElement: says whether the action can be undone, and by what", () => {
    expect(text({})).not.toContain("actionReversibleLabel");
    expect(text({ reversible: { value: false, by: [] } })).toContain("actionReversibleNo");
    const undone = text({ reversible: { value: true, by: ["reopenOrder", "cancelOrder"] } });
    expect(undone).toContain("actionReversibleYes");
    expect(undone).toContain("reopenOrder, cancelOrder");
  });

  it("REQ-044 selectElement: says who approves the action, and what they check", () => {
    expect(text({})).not.toContain("actionApprovalLabel");
    expect(text({ approval: { by: "requester", description: "Check the date." } })).toContain("actionApprovalRequester — Check the date.");
    expect(text({ approval: { by: "reviewer", description: "Another admin." } })).toContain("actionApprovalReviewer — Another admin.");
  });

  it("REQ-077 selectElement: shows the examples and what is expected of them", () => {
    expect(text({})).not.toContain("actionExamplesLabel");
    const shown = text({ examples: [{ name: "One", setup: "" }, { name: "Too many", setup: "seats = 9", rejectedBy: ["capacity"] }] });
    expect(shown).toContain("One → actionExampleAccepted");
    expect(shown).toContain("Too many: seats = 9 → actionExampleRejected capacity");
  });
});

describe("createActionsPanel", () => {
  it("selects and deselects an action, reporting it to the caller", () => {
    const onSelect = vi.fn();
    const panel = createActionsPanel(strings, { onSelect, onRevealInSource: vi.fn(), onExportTools: vi.fn(), onShowOnly: vi.fn() });
    panel.update([ACTION], false);
    const header = panel.element.querySelector<HTMLButtonElement>(".action-item-header")!;
    header.click();
    expect(onSelect).toHaveBeenLastCalledWith(ACTION);
    expect(panel.element.querySelector(".action-details")).not.toBeNull();
    panel.element.querySelector<HTMLButtonElement>(".action-item-header")!.click();
    expect(onSelect).toHaveBeenLastCalledWith(undefined);
  });

  it("clears the selection when the action disappears", () => {
    const onSelect = vi.fn();
    const panel = createActionsPanel(strings, { onSelect, onRevealInSource: vi.fn(), onExportTools: vi.fn(), onShowOnly: vi.fn() });
    panel.update([ACTION], false);
    panel.element.querySelector<HTMLButtonElement>(".action-item-header")!.click();
    panel.update([], false);
    expect(onSelect).toHaveBeenLastCalledWith(undefined);
    expect(panel.element.textContent).toContain("actionsEmpty");
  });

  it("starts hidden and asks the host to export tools", () => {
    const onExportTools = vi.fn();
    const panel = createActionsPanel(strings, { onSelect: vi.fn(), onRevealInSource: vi.fn(), onExportTools, onShowOnly: vi.fn() });
    expect(panel.isVisible()).toBe(false);
    panel.element.querySelector<HTMLButtonElement>(".sparql-panel-header button")!.click();
    expect(onExportTools).toHaveBeenCalled();
  });
});

describe("renderLegend for Object Ontology models", () => {
  it("shows object type, interface, link and implements rows", () => {
    const schema: SchemaModel = {
      entities: [
        { id: "a", name: "A", origin: "objectType", properties: [], instanceCount: 0, icon: "x", colorIndex: 0, connectionGroup: { index: 1, count: 1, size: 2 } },
        { id: "i", name: "I", origin: "interface", properties: [], instanceCount: 0, icon: "x", colorIndex: 0, connectionGroup: { index: 1, count: 1, size: 2 } },
      ],
      relations: [
        { id: "l", name: "l", source: "a", target: "a", kind: "linkType", cardinality: "one-to-many", provenance: "declared" },
        { id: "m", name: "", source: "a", target: "i", kind: "implements", cardinality: "unspecified", provenance: "declared" },
      ],
      unattachedProperties: [],
      isEmpty: false,
    };
    const container = document.createElement("div");
    renderLegend(container, strings, schema);
    const text = container.textContent ?? "";
    expect(text).toContain("legendObjectType");
    expect(text).toContain("legendInterface");
    expect(text).toContain("legendLinkType");
    expect(text).toContain("legendImplements");
    expect(text).not.toContain("legendClass");
  });
});

describe("Show only what belongs to it", () => {
  function open(canShowOnly: boolean): { panel: ReturnType<typeof createActionsPanel>; onShowOnly: ReturnType<typeof vi.fn>; button: HTMLButtonElement | undefined } {
    const onShowOnly = vi.fn();
    const panel = createActionsPanel(strings, { onSelect: vi.fn(), onRevealInSource: vi.fn(), onExportTools: vi.fn(), onShowOnly });
    panel.update([ACTION], canShowOnly);
    panel.element.querySelector<HTMLButtonElement>(".action-item-header")?.click();
    return { panel, onShowOnly, button: Array.from(panel.element.querySelectorAll("button")).find((b) => b.textContent === "sliceStartLabel") };
  }

  it("REQ-016 setDiagramSlice: asks for the selected action", () => {
    const { onShowOnly, button } = open(true);
    button?.click();
    expect(onShowOnly).toHaveBeenCalledWith(ACTION.id);
  });

  it("REQ-016 setDiagramSlice: is not offered where nothing can be cut out", () => {
    expect(open(false).button).toBeUndefined();
  });
});
