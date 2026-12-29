import { createHash } from "node:crypto";
import { actionContents, CONTENT_VERSION, type ObjectOntology } from "@yaggytter/object-ontology-core";

const FINGERPRINT_LENGTH = 12;

/** `1:3f9c0a…` for each action type by its name: the way it is made, and the start of the SHA-256 of the content. */
// Ontology: actionTypes.analyzeImpact (REQ-083)
export function actionFingerprints(ontology: ObjectOntology): ReadonlyMap<string, string> {
  return new Map([...actionContents(ontology)].map(([name, content]) => [name, `${CONTENT_VERSION}:${createHash("sha256").update(content).digest("hex").slice(0, FINGERPRINT_LENGTH)}`]));
}
