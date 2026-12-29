import type { ActionView } from "../../src/objectOntology/actionView";
import type { DiagramSlice } from "../../src/objectOntology/diagramSlice";
import type { SchemaModel } from "../../src/rdf/schemaModel";
import type { UiStrings, WebviewToHostMessage } from "../../src/shared/messages";
import { slicedSchema } from "../graph/sliceSchema";

export interface SliceControllerDeps {
  backButton: HTMLButtonElement;
  allButton: HTMLButtonElement;
  post: (message: WebviewToHostMessage) => void;
}

export interface SliceSnapshot {
  slice?: DiagramSlice;
  requested: string[];
  history: string[][];
}

export interface SliceController {
  /** `enabled` is false for RDF documents, which have no slices. */
  install: (strings: UiStrings, enabled: boolean) => void;
  /** Only the schema view of an Object Ontology draws slices. */
  canStart: () => boolean;
  /** What the host says is drawn now; undefined for everything. */
  receive: (slice: DiagramSlice | undefined) => void;
  current: () => DiagramSlice | undefined;
  /** Draws only what belongs to this element. */
  start: (id: string) => void;
  /** Adds what belongs to this element. */
  expand: (id: string) => void;
  /** False when there is nothing to go back to. */
  back: () => boolean;
  showAll: () => void;
  schemaOf: (schema: SchemaModel) => SchemaModel;
  actionsOf: (actions: readonly ActionView[]) => ActionView[];
  /** The action types that the drawing starts from. */
  startActions: (actions: readonly ActionView[]) => ActionView[];
  /** The buttons are there only while the schema view draws a slice. */
  refreshChrome: (isSchemaView: boolean) => void;
  snapshot: () => SliceSnapshot;
  restore: (snapshot: SliceSnapshot) => void;
}

/**
 * Owns which elements the schema view starts from, and the way back. The host
 * finds what belongs to them, with the same function as `oont slice`.
 */
// Ontology: actionTypes.setDiagramSlice, actionTypes.stepBackSlice (REQ-016)
export function createSliceController({ backButton, allButton, post }: SliceControllerDeps): SliceController {
  let isEnabled = false;
  let isSchema = false;
  const canStart = (): boolean => isEnabled && isSchema;
  let slice: DiagramSlice | undefined;
  let requested: string[] = [];
  let history: string[][] = [];

  const request = (starts: string[]): void => {
    requested = starts;
    post({ type: "setSlice", starts });
  };
  const go = (starts: string[]): void => {
    if (!canStart() || starts.join("\n") === requested.join("\n")) {
      return;
    }
    history = [...history, requested];
    request(starts);
  };
  const back = (): boolean => {
    const previous = history.at(-1);
    if (!previous) {
      return false;
    }
    history = history.slice(0, -1);
    request(previous);
    return true;
  };
  const showAll = (): void => {
    history = [];
    request([]);
  };
  backButton.addEventListener("click", back);
  allButton.addEventListener("click", showAll);

  return {
    install: (strings, enabled) => {
      isEnabled = enabled;
      backButton.textContent = strings.explorationBackLabel;
      allButton.textContent = strings.sliceAllLabel;
    },
    canStart,
    receive: (next) => {
      slice = next;
    },
    current: () => slice,
    start: (id) => go([id]),
    expand: (id) => go(requested.includes(id) ? requested : [...requested, id]),
    back,
    showAll,
    schemaOf: (schema) => (slice ? slicedSchema(schema, slice) : schema),
    actionsOf: (actions) => actions.filter((a) => !slice || !isSchema || slice.actionIds.includes(a.id)),
    startActions: (actions) => actions.filter((a) => slice?.starts.some((s) => s.id === a.id)),
    refreshChrome: (isSchemaView) => {
      isSchema = isSchemaView;
      const isShown = isSchemaView && slice !== undefined;
      backButton.hidden = !isShown || history.length === 0;
      allButton.hidden = !isShown;
    },
    snapshot: () => ({ slice, requested, history }),
    restore: (snapshot) => {
      ({ slice, requested, history } = snapshot);
    },
  };
}
