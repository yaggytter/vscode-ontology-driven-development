import type { ActionView } from "../../src/objectOntology/actionView";
import type { DiagramArea } from "../../src/objectOntology/diagramAreas";
import type { DiagramSlice } from "../../src/objectOntology/diagramSlice";
import type { SchemaModel } from "../../src/rdf/schemaModel";
import type { UiStrings, WebviewToHostMessage } from "../../src/shared/messages";
import { areaMapSchema } from "../graph/areaSchema";
import { slicedSchema } from "../graph/sliceSchema";

export interface SliceControllerDeps {
  backButton: HTMLButtonElement;
  mapButton: HTMLButtonElement;
  allButton: HTMLButtonElement;
  post: (message: WebviewToHostMessage) => void;
}

export interface SliceSnapshot {
  slice?: DiagramSlice;
  areas?: DiagramArea[];
  isWhole: boolean;
  startsWithMap?: boolean;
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
  /** The areas of a large ontology; undefined for one that starts with everything. */
  setAreas: (areas: DiagramArea[] | undefined) => void;
  /** The areas while the map of them is drawn. */
  map: () => DiagramArea[] | undefined;
  layoutNamespace: () => "schema" | "area" | "slice";
  current: () => DiagramSlice | undefined;
  /** Draws only what belongs to this element. */
  start: (id: string) => void;
  /** Adds what belongs to this element. */
  expand: (id: string) => void;
  canGoBack: () => boolean;
  /** False when there is nothing to go back to. */
  back: () => boolean;
  showAll: () => void;
  showMap: () => void;
  schemaOf: (schema: SchemaModel) => SchemaModel;
  actionsOf: (actions: readonly ActionView[]) => ActionView[];
  /** The action types that the drawing starts from. */
  startActions: (actions: readonly ActionView[]) => ActionView[];
  /** The buttons are there only while the schema view draws a slice. */
  refreshChrome: (isSchemaView: boolean) => void;
  snapshot: () => SliceSnapshot;
  restore: (snapshot: SliceSnapshot) => void;
}

/** A start that no element has: the host finds nothing for it, and so everything is drawn. */
const EVERYTHING = "everything";

/**
 * Owns which elements the schema view starts from, and the way back. The host
 * finds what belongs to them, with the same function as `oont slice`. A large
 * ontology starts with the map of its areas, and an area is one more start.
 */
// Ontology: actionTypes.setDiagramSlice, actionTypes.stepBackSlice, actionTypes.showAreaMap, actionTypes.openArea (REQ-016, REQ-017)
export function createSliceController({ backButton, mapButton, allButton, post }: SliceControllerDeps): SliceController {
  let isEnabled = false;
  let isSchema = false;
  const canStart = (): boolean => isEnabled && isSchema;
  let slice: DiagramSlice | undefined;
  let areas: DiagramArea[] | undefined;
  /** Everything is drawn although there is a map: it was asked for, or no start is left. */
  let isWhole = false;
  /** How the first drawing began. One that began with everything keeps it when the ontology gets large. */
  let startsWithMap: boolean | undefined;
  let strings: UiStrings | undefined;
  let requested: string[] = [];
  let history: string[][] = [];

  const map = (): DiagramArea[] | undefined => (slice || isWhole ? undefined : areas);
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
    request(areas ? [EVERYTHING] : []);
  };
  const showMap = (): void => go([]);
  backButton.addEventListener("click", back);
  mapButton.addEventListener("click", showMap);
  allButton.addEventListener("click", showAll);

  return {
    install: (nextStrings, enabled) => {
      strings = nextStrings;
      isEnabled = enabled;
      backButton.textContent = strings.explorationBackLabel;
      mapButton.textContent = strings.areaMapLabel;
      allButton.textContent = strings.sliceAllLabel;
    },
    canStart,
    receive: (next) => {
      slice = next;
      isWhole = !next && requested.length > 0;
    },
    setAreas: (next) => {
      areas = next;
      startsWithMap ??= next !== undefined;
      if (next && !startsWithMap) {
        startsWithMap = true;
        requested = requested.length === 0 ? [EVERYTHING] : requested;
        history = history.map((starts) => (starts.length === 0 ? [EVERYTHING] : starts));
      }
    },
    map,
    layoutNamespace: () => {
      if (!areas) {
        return "schema";
      }
      if (slice) {
        return slice.area ? "area" : "slice";
      }
      return isWhole ? "schema" : "area";
    },
    current: () => slice,
    start: (id) => go([id]),
    expand: (id) => go(requested.includes(id) ? requested : [...requested, id]),
    canGoBack: () => isSchema && history.length > 0,
    back,
    showAll,
    showMap,
    schemaOf: (schema) => {
      if (slice) {
        return slicedSchema(schema, slice);
      }
      const drawnAreas = map();
      return drawnAreas && strings && !schema.isEmpty ? areaMapSchema(schema, drawnAreas, strings) : schema;
    },
    actionsOf: (actions) => actions.filter((a) => !slice || !isSchema || slice.actionIds.includes(a.id)),
    startActions: (actions) => actions.filter((a) => slice?.starts.some((s) => s.id === a.id)),
    refreshChrome: (isSchemaView) => {
      isSchema = isSchemaView;
      backButton.hidden = !isSchemaView || history.length === 0;
      mapButton.hidden = !isSchemaView || !areas || map() !== undefined;
      allButton.hidden = !isSchemaView || (!slice && !map());
    },
    snapshot: () => ({ slice, areas, isWhole, startsWithMap, requested, history }),
    restore: (snapshot) => {
      ({ slice, areas, isWhole, startsWithMap, requested, history } = snapshot);
    },
  };
}
