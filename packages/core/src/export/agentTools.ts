import { actionCallers, type ObjectOntology, type OoApproval, type OoActionType, type OoParameter, type OoPropertyType, type OoRule } from "../model";
import { describeAlias, describeAllowedFrom, describeLinkEnds, describeSetValues } from "./ruleText";

/**
 * Converts action types into tool definitions an LLM agent can call.
 *
 * The output follows the shape shared by MCP's `tools/list` and most
 * function-calling APIs — `name`, `description`, and a JSON Schema
 * `inputSchema` — so it can be pasted into an MCP server, an Anthropic /
 * OpenAI tool list, or an agent framework with little or no glue. The
 * ontology is the single source of truth: parameter types, required flags,
 * enums and validation rules all come from the action definition, which is
 * exactly what keeps an agent's writes inside the guard rails the ontology
 * declares.
 */
export interface JsonSchema {
  type?: string;
  description?: string;
  enum?: string[];
  format?: string;
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface AgentToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  /** MCP tool annotations; only for actions that state `reversible` or `approval`. */
  annotations?: { destructiveHint: boolean };
}

export interface AgentToolsDocument {
  /** Where the definitions came from — lets a reader trace a tool back to its ontology. */
  source: { ontology: string; format: "object-ontology/1" };
  tools: AgentToolDefinition[];
}

function scalarSchema(type: OoPropertyType): JsonSchema {
  switch (type) {
    case "integer":
      return { type: "integer" };
    case "decimal":
    case "double":
      return { type: "number" };
    case "boolean":
      return { type: "boolean" };
    case "date":
      return { type: "string", format: "date" };
    case "timestamp":
      return { type: "string", format: "date-time" };
    case "geopoint":
      return { type: "string", description: "Latitude,longitude" };
    case "string":
      return { type: "string" };
  }
}

function parameterSchema(ontology: ObjectOntology, parameter: OoParameter): JsonSchema {
  let schema: JsonSchema;
  if (parameter.type === "objectRef") {
    const target = ontology.objectTypes.find((t) => t.apiName === parameter.objectType);
    const keyType = target?.properties.find((p) => p.apiName === target.primaryKey)?.type ?? "string";
    schema = {
      ...scalarSchema(keyType),
      description: `Primary key (${target?.primaryKey ?? "id"}) of the ${parameter.objectType ?? "object"}`,
    };
  } else {
    schema = scalarSchema(parameter.type);
  }
  if (parameter.enumValues && parameter.enumValues.length > 0) {
    schema = { ...schema, enum: parameter.enumValues };
  }
  const description = [parameter.displayName, parameter.description, schema.description].filter(Boolean).join(" — ");
  if (description) {
    schema = { ...schema, description };
  }
  return parameter.isArray ? { type: "array", items: schema, description: schema.description } : schema;
}

// Ontology: actionTypes.exportOntology (REQ-040, REQ-008)
function describeEffect(ontology: ObjectOntology, rule: OoRule): string {
  if (rule.op === "createLink" || rule.op === "deleteLink") {
    return `${rule.op} ${rule.linkType ?? ""}${describeLinkEnds(ontology, rule)}`;
  }
  const sets = describeSetValues(rule);
  return `${rule.op} ${rule.objectType ?? ""}${describeAlias(rule)}${sets ? ` setting ${sets}` : ""}`;
}

/** The conditions name this parameter, so the agent has to know whom they are about. */
// Ontology: actionTypes.exportOntology (REQ-045)
function describeActor(parameter: OoParameter): string {
  const line = `Filled by the server: ${parameter.id} (${parameter.objectType ?? "object"}) is the signed-in user, not an input.`;
  return parameter.description ? `${line} — ${parameter.description}` : line;
}

function describeApproval(approval: OoApproval): string {
  return approval.by === "requester"
    ? `Requires confirmation before it is called: ${approval.description} Ask the user to confirm first.`
    : `Requires approval by another person before it is called: ${approval.description} The user's own confirmation is not enough.`;
}

/**
 * MCP's `destructiveHint` says whether a tool changes or removes what is
 * there (true) or only adds to it (false), so it follows from the rules; it
 * does not say whether the action can be undone.
 */
// Ontology: actionTypes.exportOntology (REQ-044)
function annotationsOf(action: OoActionType): Pick<AgentToolDefinition, "annotations"> {
  if ((action.reversible === undefined && !action.approval) || action.rules.length === 0) {
    return {};
  }
  return { annotations: { destructiveHint: action.rules.some((rule) => rule.op !== "createObject" && rule.op !== "createLink") } };
}

// Ontology: actionTypes.exportOntology (REQ-040, REQ-007, REQ-044)
function describeAction(ontology: ObjectOntology, action: OoActionType): string {
  const lines = [action.displayName ?? action.apiName];
  if (action.description) {
    lines.push(action.description);
  }
  lines.push(...action.parameters.filter((p) => p.from === "actor").map(describeActor));
  const effects = action.rules.map((rule) => `${describeEffect(ontology, rule)}${rule.description ? ` (${rule.description})` : ""}`);
  if (effects.length > 0) {
    lines.push(`Effects: ${effects.join("; ")}.`);
  }
  if (action.allowedFrom?.length) {
    lines.push(`Allowed from: ${describeAllowedFrom(action).join("; ")}`);
  }
  if (action.validations.length > 0) {
    lines.push(`Preconditions (the call is rejected otherwise): ${action.validations.map((v) => v.description).join(" ")}`);
  }
  if (action.sideEffects.length > 0) {
    lines.push(`Side effects: ${action.sideEffects.join(" ")}`);
  }
  if (action.reversible === false) {
    lines.push("Irreversible: this action cannot be undone by any action in this ontology.");
  }
  if (action.reversedBy) {
    lines.push(`Reversible by: ${action.reversedBy.join(", ")}.`);
  }
  if (action.approval) {
    lines.push(describeApproval(action.approval));
  }
  if (action.trigger) {
    lines.push(`Trigger (${action.trigger.kind}): ${action.trigger.description}`);
  }
  return lines.join("\n");
}

/** Tool names must be safe identifiers for every major tool-calling API. */
function toolName(apiName: string): string {
  return apiName.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
}

export interface AgentToolsOptions {
  /** API names of the only action types to write; all that agents may call when absent. */
  actions?: readonly string[];
}

/** Why an action type cannot be named in `AgentToolsOptions.actions`; undefined when it can. */
// Ontology: actionTypes.exportOntology (REQ-040, REQ-009)
export function agentActionProblem(ontology: ObjectOntology, apiName: string): string | undefined {
  const action = ontology.actionTypes.find((a) => a.apiName === apiName);
  if (!action) {
    return `The ontology has no action type "${apiName}".`;
  }
  const callers = actionCallers(action);
  return callers.includes("agent") ? undefined : `Agents may not call ${apiName}: its callers are ${callers.join(", ")}.`;
}

// Ontology: actionTypes.exportOntology (REQ-040, REQ-009)
export function buildAgentTools(ontology: ObjectOntology, options: AgentToolsOptions = {}): AgentToolsDocument {
  const exported = ontology.actionTypes.filter(
    (action) => actionCallers(action).includes("agent") && (options.actions?.includes(action.apiName) ?? true),
  );
  return {
    source: { ontology: ontology.name, format: "object-ontology/1" },
    tools: exported.map((action) => {
      const properties: Record<string, JsonSchema> = {};
      const inputs = action.parameters.filter((p) => p.from !== "actor");
      for (const parameter of inputs) {
        properties[parameter.id] = parameterSchema(ontology, parameter);
      }
      return {
        name: toolName(action.apiName),
        description: describeAction(ontology, action),
        inputSchema: {
          type: "object",
          properties,
          required: inputs.filter((p) => p.required).map((p) => p.id),
          additionalProperties: false,
        },
        ...annotationsOf(action),
      };
    }),
  };
}

/**
 * The agent tool definitions exactly as the VS Code export and `oont export
 * tools` write them: pretty-printed JSON with a trailing newline.
 */
export function agentToolsJson(ontology: ObjectOntology, options: AgentToolsOptions = {}): string {
  return `${JSON.stringify(buildAgentTools(ontology, options), null, 2)}\n`;
}
