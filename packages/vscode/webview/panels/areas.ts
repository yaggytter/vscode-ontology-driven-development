import type { DiagramArea } from "../../src/objectOntology/diagramAreas";
import type { ActionView } from "../../src/objectOntology/actionView";
import type { UiStrings } from "../../src/shared/messages";
import { clear, h } from "../dom";
import { areaCounts, areaName } from "../graph/areaSchema";

function list(items: ReadonlyArray<{ id: string; label: string; meta?: string }>, onPick: (id: string) => void): HTMLElement {
  return h("ul", {
    className: "area-list",
    children: items.map(({ id, label, meta }) =>
      h("li", {
        children: [
          h("button", {
            className: "exploration-item",
            attrs: { type: "button" },
            onClick: () => onPick(id),
            children: [h("span", { className: "exploration-item-label", text: label }), ...(meta ? [h("span", { className: "inspector-meta", text: meta })] : [])],
          }),
        ],
      }),
    ),
  });
}

/** The boxes of the map as buttons, so that the keyboard reaches them. */
// Ontology: actionTypes.showAreaMap (REQ-017)
export function renderAreaList(container: HTMLElement, strings: UiStrings, areas: readonly DiagramArea[], onOpen: (id: string) => void): void {
  clear(container);
  container.append(
    h("h3", { className: "action-card-title", text: strings.areaListLabel }),
    h("p", { className: "inspector-hint", text: strings.areaListHint }),
    list(areas.map((area) => ({ id: area.id, label: areaName(area, strings), meta: areaCounts(area, strings) })), onOpen),
  );
}

/** The actions that touch the area. Each opens what belongs only to it. */
// Ontology: actionTypes.openArea (REQ-017)
export function renderAreaActions(container: HTMLElement, strings: UiStrings, area: DiagramArea, actions: readonly ActionView[], onStart: (id: string) => void): void {
  clear(container);
  const inside = actions.filter((action) => area.actionIds.includes(action.id));
  container.append(
    h("h3", { className: "action-card-title", text: areaName(area, strings) }),
    h("p", { className: "inspector-hint", text: strings.areaListHint }),
    h("h4", { className: "panel-heading", text: `${strings.areaActionsLabel} (${inside.length})` }),
    list(inside.map((action) => ({ id: action.id, label: action.name })), onStart),
  );
}
