import { clear, h } from "../dom";
import type { UiStrings } from "../../src/shared/messages";
import type { ExploredNode, NeighborGroup, TypeChip } from "../graph/exploreTriples";

/**
 * DOM for the triples view's exploration (REQ-015): the list of roots to
 * start from, and the selected node's connections. Built with `h()` and
 * `textContent` only, since every label comes from an untrusted document.
 */

export interface StartCallbacks {
  onQuery: (query: string) => void;
  onPickRoot: (id: string) => void;
}

export interface StartContent {
  query: string;
  candidates: readonly ExploredNode[];
  sparqlMatches: readonly TypeChip[];
  /** True for an Object Ontology without example objects: nothing to explore. */
  hasNoInstances: boolean;
}

function rootButton(item: TypeChip, meta: string | undefined, onPick: (id: string) => void): HTMLButtonElement {
  return h("button", {
    className: "exploration-item",
    attrs: { type: "button", title: item.id },
    children: [
      h("span", { className: "exploration-item-label", text: item.label }),
      ...(meta ? [h("span", { className: "exploration-item-meta", text: meta })] : []),
    ],
    onClick: () => onPick(item.id),
  });
}

/** Fills the "where to start" overlay. Keeps the filter input so typing is not interrupted. */
export function renderExplorationStart(
  container: HTMLElement,
  strings: UiStrings,
  content: StartContent,
  callbacks: StartCallbacks,
): void {
  let input = container.querySelector<HTMLInputElement>("input.exploration-filter");
  if (!input) {
    clear(container);
    input = h("input", {
      className: "exploration-filter",
      attrs: { type: "search", placeholder: strings.explorationFilterPlaceholder, "aria-label": strings.explorationFilterPlaceholder },
    });
    const field = input;
    field.addEventListener("input", () => callbacks.onQuery(field.value));
    container.append(
      h("h3", { className: "exploration-title", text: strings.explorationStartTitle }),
      h("p", { className: "inspector-hint", text: strings.explorationStartHint }),
      field,
      h("div", { className: "exploration-lists" }),
    );
  }
  if (input.value !== content.query) {
    input.value = content.query;
  }
  const lists = container.querySelector<HTMLElement>(".exploration-lists")!;
  clear(lists);

  if (content.hasNoInstances) {
    lists.appendChild(h("p", { className: "inspector-hint", text: strings.explorationNoInstances }));
    return;
  }
  if (content.sparqlMatches.length > 0) {
    lists.appendChild(h("h4", { className: "panel-heading", text: strings.explorationSparqlMatchesLabel }));
    const list = h("div", { className: "exploration-list", attrs: { role: "list" } });
    content.sparqlMatches.forEach((item) => list.appendChild(rootButton(item, undefined, callbacks.onPickRoot)));
    lists.appendChild(list);
  }
  lists.appendChild(h("h4", { className: "panel-heading", text: strings.explorationCandidatesLabel }));
  if (content.candidates.length === 0) {
    lists.appendChild(h("p", { className: "inspector-hint", text: strings.explorationNoCandidates }));
    return;
  }
  const list = h("div", { className: "exploration-list", attrs: { role: "list" } });
  for (const candidate of content.candidates) {
    const meta = strings.explorationConnectionCount.replace("{0}", String(candidate.hiddenNeighborCount));
    list.appendChild(rootButton(candidate, meta, callbacks.onPickRoot));
  }
  lists.appendChild(list);
}

/** What the drawing shows of the selected node's neighbors. */
export interface DrawnState {
  /** A drawn neighbor's state, or undefined when it is not drawn. */
  neighbor: (id: string) => { hiddenNeighborCount: number; isExpanded: boolean } | undefined;
  /** Members of a collapsed "+N" group not drawn yet; 0 when the group is not collapsed. */
  collapsedCount: (groupId: string) => number;
}

export interface ConnectionsCallbacks {
  onPickRoot: (id: string) => void;
  onExpand: (id: string) => void;
  onRevealInSource: (id: string) => void;
}

/** Fills the side list with the selected node's types, values and connections. */
export function renderConnections(
  container: HTMLElement,
  strings: UiStrings,
  node: ExploredNode | undefined,
  groups: readonly NeighborGroup[],
  callbacks: ConnectionsCallbacks,
  drawn: DrawnState,
): void {
  clear(container);
  if (!node) {
    container.appendChild(h("p", { className: "inspector-hint", text: strings.explorationSelectHint }));
    return;
  }
  // tabindex -1 lets the list take focus back after it is rebuilt (NFR-003).
  container.appendChild(
    h("h3", { className: "exploration-title", text: node.label, attrs: { title: node.id, tabindex: "-1" } }),
  );
  if (node.comment) {
    container.appendChild(h("p", { className: "inspector-description", text: node.comment }));
  }
  const actions = h("div", { className: "exploration-actions" });
  if (!node.isExpanded && node.hiddenNeighborCount > 0) {
    actions.appendChild(
      h("button", {
        className: "toolbar-btn",
        attrs: { type: "button" },
        text: strings.explorationExpandLabel.replace("{0}", String(node.hiddenNeighborCount)),
        onClick: () => callbacks.onExpand(node.id),
      }),
    );
  }
  if (!node.isRoot) {
    actions.appendChild(
      h("button", {
        className: "toolbar-btn",
        attrs: { type: "button" },
        text: strings.explorationMakeRootLabel,
        onClick: () => callbacks.onPickRoot(node.id),
      }),
    );
  }
  actions.appendChild(
    h("button", {
      className: "toolbar-btn",
      attrs: { type: "button" },
      text: strings.revealInSource,
      onClick: () => callbacks.onRevealInSource(node.id),
    }),
  );
  container.appendChild(actions);

  if (node.typeChips.length > 0) {
    container.appendChild(h("h4", { className: "panel-heading", text: strings.explorationTypesLabel }));
    const chips = h("div", { className: "exploration-chips" });
    node.typeChips.forEach((chip) =>
      chips.appendChild(
        chip.explorable
          ? h("button", {
              className: "exploration-chip",
              attrs: { type: "button", title: chip.id },
              text: chip.label,
              onClick: () => callbacks.onPickRoot(chip.id),
            })
          : h("span", { className: "exploration-chip exploration-chip-static", attrs: { title: chip.id }, text: chip.label }),
      ),
    );
    container.appendChild(chips);
  }
  if (node.rows.length > 0) {
    container.appendChild(h("h4", { className: "panel-heading", text: strings.explorationValuesLabel }));
    const list = h("ul", { className: "inspector-list" });
    node.rows.forEach((row) => list.appendChild(h("li", { className: "inspector-list-item", text: row })));
    container.appendChild(list);
  }
  for (const group of groups) {
    const arrow = group.direction === "out" ? "→" : "←";
    const directionLabel = group.direction === "out" ? strings.explorationOutgoingLabel : strings.explorationIncomingLabel;
    container.appendChild(
      h("h4", {
        className: "exploration-predicate",
        text: `${arrow} ${group.predicateLabel} (${group.items.length})`,
        attrs: { "aria-label": `${directionLabel}: ${group.predicateLabel} (${group.items.length})` },
      }),
    );
    const list = h("div", { className: "exploration-list", attrs: { role: "list" } });
    group.items.forEach((item) => list.appendChild(connectionRow(item, strings, callbacks, drawn)));
    const collapsed = drawn.collapsedCount(group.groupId);
    if (collapsed > 0) {
      list.appendChild(
        h("button", {
          className: "toolbar-btn exploration-more",
          attrs: { type: "button" },
          text: strings.explorationShowMoreLabel.replace("{0}", String(collapsed)),
          onClick: () => callbacks.onExpand(group.groupId),
        }),
      );
    }
    container.appendChild(list);
  }
}

/**
 * One neighbor: its name makes it the root, and when it is drawn with more
 * behind it, a second button expands it in place — the keyboard's way to
 * grow the drawing (NFR-003), since the canvas cannot take focus.
 */
function connectionRow(item: TypeChip, strings: UiStrings, callbacks: ConnectionsCallbacks, drawn: DrawnState): HTMLElement {
  const state = drawn.neighbor(item.id);
  const row = h("div", { className: "exploration-row", attrs: { role: "listitem" } });
  row.appendChild(rootButton(item, undefined, callbacks.onPickRoot));
  if (state && !state.isExpanded && state.hiddenNeighborCount > 0) {
    row.appendChild(
      h("button", {
        className: "exploration-expand",
        attrs: { type: "button", "aria-label": `${item.label}: ${strings.explorationExpandLabel.replace("{0}", String(state.hiddenNeighborCount))}` },
        text: strings.explorationExpandLabel.replace("{0}", String(state.hiddenNeighborCount)),
        onClick: () => callbacks.onExpand(item.id),
      }),
    );
  }
  return row;
}
