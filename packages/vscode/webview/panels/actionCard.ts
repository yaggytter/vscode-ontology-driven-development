import type { ActionView } from "../../src/objectOntology/actionView";
import type { UiStrings } from "../../src/shared/messages";
import { clear, h } from "../dom";
import { exampleLines, section } from "./actions";

type Effect = ActionView["effects"][number];

const EFFECT_LABEL = {
  createObject: "cardCreates",
  modifyObject: "cardChanges",
  deleteObject: "cardDeletes",
  createLink: "cardLinks",
  deleteLink: "cardUnlinks",
} as const satisfies Record<Effect["op"], keyof UiStrings>;

function effectLine({ op, target, values, description }: Effect, strings: UiStrings): string {
  const line = strings[EFFECT_LABEL[op]].replace("{0}", () => target);
  return [line, ...(values ? [values] : []), ...(description ? [description] : [])].join(" — ");
}

/** The conditions in plain words. The expressions are for developers, so they are folded away. */
function conditionSection({ conditions }: ActionView, strings: UiStrings): HTMLElement | undefined {
  const element = section(strings.actionValidationsLabel, conditions.map((c) => c.description));
  const expressions = conditions.flatMap(({ expr }) => (expr ? [expr] : []));
  if (element && expressions.length > 0) {
    const items = expressions.map((expr) => h("li", { children: [h("code", { text: expr })] }));
    element.appendChild(
      h("details", {
        className: "inspector-disclosure",
        children: [h("summary", { text: strings.cardExpressionsLabel }), h("ul", { className: "action-section-list", children: items })],
      }),
    );
  }
  return element;
}

function card(action: ActionView, strings: UiStrings, onRevealInSource: (id: string) => void): HTMLElement {
  const sections = [
    section(strings.cardDoesLabel, action.description ? [action.description] : []),
    section(strings.cardEffectsLabel, action.effects.map((effect) => effectLine(effect, strings))),
    section(strings.actionAllowedFromLabel, action.allowedFrom ?? []),
    conditionSection(action, strings),
    section(strings.actionSideEffectsLabel, action.sideEffects),
    section(strings.requirementsLabel, action.requirements ?? []),
    section(strings.actionExamplesLabel, exampleLines(action, strings)),
  ];
  return h("section", {
    className: "action-card",
    children: [
      h("h3", { className: "action-card-title", text: action.name }),
      h("code", { className: "action-item-api", text: action.apiName }),
      ...sections.filter((el): el is HTMLElement => el !== undefined),
      h("button", { className: "inspector-reveal-btn", text: strings.revealInSource, attrs: { type: "button" }, onClick: () => onRevealInSource(action.id) }),
    ],
  });
}

/** One page per action type that the drawing starts from, for the people who know the business. */
// Ontology: actionTypes.setDiagramSlice (REQ-016)
export function renderActionCards(container: HTMLElement, strings: UiStrings, actions: readonly ActionView[], onRevealInSource: (id: string) => void): void {
  clear(container);
  actions.forEach((action) => container.appendChild(card(action, strings, onRevealInSource)));
}
