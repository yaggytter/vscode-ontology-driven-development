# Troubleshooting

## The diagram is empty

- Check the Problems panel. If the file has a syntax error, the diagram draws only what could be read, which may be nothing.
- An ontology with no `rdf:type` / class / property / individual triples at all will show an empty diagram by design — there's nothing to draw yet.

## My SPARQL query returned rows, but the diagram didn't change

Check the **On match:** selector in the SPARQL panel first — if it is set to **No graph effect**, the result is text-only by design.

Otherwise, the most likely reason is that the query matched things the current view doesn't draw. The **Schema** view draws classes; the **Triples** view draws every resource. So a query matching individuals highlights their *class* in the schema view, and the individuals themselves in the triples view. If nothing lights up in the schema view, try switching to **Triples** and running the query again. When the Triples view is exploring, it draws only the part you walked to; open **Choose start** to find the matches listed under **SPARQL matches** and start from one of them, or choose **All**.

Note that you do *not* need to return a resource in order to highlight it: a query that projects only literals (labels, prices, names) still highlights the resources carrying those literals. If a query returns rows and still highlights nothing in either view, that's worth an issue report.

An `ASK` query never highlights anything — it answers `true`/`false` and has no resources to point at.

## My SPARQL query failed or returned nothing

- A syntax error is reported in the panel and the diagram is left untouched. Check for a missing `PREFIX`, an unbalanced `{`, or a `.` at the end of the last pattern.
- Returning zero rows is a valid answer. Try one of the built-in **Examples:** to confirm the panel works against this document, then narrow from there.
- Remember to declare a prefix for your own namespace. The examples declare only `rdf:`, `rdfs:` and `owl:` (`oont:` instead of `owl:` for an Object Ontology), so a pattern using your ontology's terms needs its own `PREFIX` line.
- Queries run against the file as it currently is in the editor, including unsaved changes.

See the [SPARQL tutorial](../learn/tutorial-4-sparql.md) for a guided walkthrough.

## I can't rename a node from the diagram

That entity's label isn't safely editable from the diagram right now. Common reasons:

- its existing `rdfs:label` is a multi-line (triple-quoted) string,
- it only appears nested inside `[ ... ]` or `( ... )`.

See [Format Support](format-support.md#limits-even-within-turtle) for the full list. Edit it directly in the text editor instead.

## My edit didn't apply / I got an error message

The extension re-parses every proposed edit before writing it and rejects anything that doesn't produce exactly the expected result. If you see a toast error after editing an Inspector field or using F2 rename, nothing was written — your file is unchanged. This is deliberate: it's safer to refuse an edit than to guess and risk corrupting your ontology. If this happens on a file that looks like normal Turtle to you, please file an issue with a minimal reproduction.

## `Cmd+Shift+O` / `Ctrl+Shift+O` didn't open the diagram

That's expected — it's VS Code's built-in "Go to Symbol in Editor". This extension uses `Cmd+Alt+O` / `Ctrl+Alt+O` instead, specifically so it doesn't take over a shortcut that's genuinely useful on large ontology files. Use the editor toolbar button or the Command Palette if you'd rather not memorize a new shortcut.

## RDF/XML or JSON-LD file won't let me edit from the diagram

That's by design — see [Format Support](format-support.md#why-only-turtle-is-editable-among-rdf-formats). Use **ODD: Convert to Turtle for Editing...** first.

## A JSON-LD file says "Failed to load remote context"

The document's `@context` (or an `@import`) points to a URL. The extension does not access the network, so it does not fetch remote contexts; see [Format Support](format-support.md). Replace the URL with the context itself, written inline as a JSON object.

## Node positions disappeared

Node positions are stored in VS Code's workspace state, keyed by the file's location — not inside the ontology file itself, and not synced across machines by default. If you open the same file from a different machine or a different workspace folder, it'll start with an auto-arranged layout. Use **ODD: Export Diagram Layout as JSON...** if you want to save (or share) a layout explicitly.

## A large Object Ontology opens as boxes instead of types

With more than 30 object types (`ontologyDrivenDevelopment.preview.areaMapThreshold`) in two or more areas, the diagram starts with a map of its areas. Click a box to open it, or press **Show all** to draw everything. **Map** brings the map back.

## My YAML file doesn't get a diagram button

The extension only treats a YAML or JSON file as an Object Ontology when its name ends in `.oont.yaml`, `.oont.yml`, or `.oont.json` (an untitled document also works if its first key is `objectOntology`). Rename `fleet.yaml` to `fleet.oont.yaml` and the diagram button, keybinding, and Problems-panel checks appear. Ordinary YAML files are deliberately left alone.

## An Object Ontology edit from the diagram was refused

The toast explains why. The usual causes are a YAML syntax error elsewhere in the file (fix the error shown in the Problems panel first), trying to delete a property that is the type's `primaryKey` or `titleProperty`, deleting a link type that an action's rule still uses, or editing a `.oont.json` file, which is view-only. Nothing is written when an edit is refused.

**+ Object type** and **Connect** are hidden while the diagram shows the map or only a part, and a type marked **Shown only in part** cannot be edited. Press **Show all** first.

## The exported agent tools don't enforce my validations

That is expected. The descriptions of `validations` are written into the tool descriptions so the model knows the rules (their `expr` strings go into the context summary and Turtle), but the extension does not stop an action, and it never calls a model or a service. Enforce the same checks in the code that executes the tool (your MCP server or backend). See [Object Ontology × AI Agents](../ai/tutorial-6-object-ontology-ai-agents.md). [Tutorial 8](../ai/tutorial-8-claude-code-object-ontology.md) has a working MCP server that enforces them, and refuses an action whose check is not implemented yet.

## A requirement warning I don't understand

- **`Requirement "REQ-008" is not referenced by any element.`** The registry lists a requirement that no object type, interface, link type, action type or validation names in its `requirements:` list. Add the reference to the element that realizes it, or remove the entry if the requirement was dropped. While you are still building the ontology, these warnings are your to-do list.
- **`Requirement IDs are not checked because there is no top-level requirements registry.`** Elements have `requirements:` lists, but the file has no top-level `requirements:` registry, so the IDs cannot be checked. Add the registry.
- **`Requirement "REQ-04" is not defined in requirements.`** The reference does not match any registry ID, usually because of a typo.

The [format reference](object-ontology-format.md#requirement-diagnostics) lists the requirement diagnostics.

## CLI (`oont`)

### `oont: command not found`

Install it with `npm install -g @yaggytter/object-ontology-cli` (Node.js 22.12 or later), and check that npm's global `bin` directory (`npm prefix -g`, then `bin`) is on your `PATH`. If you installed it as a development dependency of a project, run it as `npx oont`. See the [CLI reference](cli.md#install).

### Exit code 2

Exit code 2 means the command could not run at all. `oont` prints the reason, followed by the usage text, on standard error. The causes are:

- a usage mistake: an unknown command, option, `--format` value or export kind, or a missing file argument;
- a file that does not exist, cannot be read, or (for `-o`) cannot be written;
- a file named on the command line that is not an Object Ontology (next section);
- a directory with no `*.oont.yaml`, `*.oont.yml` or `*.oont.json` files in it (`No Object Ontology files ... found in ...`);
- for `oont check`, an `oont.config.yaml` that is missing or has a mistake, or a check that could not run. Its report names the check and the reason.

Exit code 1, by contrast, means the files were checked and have errors (or warnings, with `--strict`).

### "is not an Object Ontology file"

```text
oont: notes.yaml is not an Object Ontology file (expected *.oont.yaml|yml|json or a first key objectOntology).
```

`oont validate` checks a file named on the command line only if its name ends in `.oont.yaml`, `.oont.yml` or `.oont.json`, or if its first key is `objectOntology`. Rename the file (for example `notes.yaml` to `notes.oont.yaml`) or make `objectOntology: 1` its first line. When you pass a directory instead, only `*.oont.*` files are searched, whatever their content, and `node_modules` and dot directories are skipped.

### An export wrote nothing because of errors

`export` writes nothing when the file has errors, and exits with code 1. Fix the errors it printed on standard error (the same ones `oont validate` reports) and run it again. Warnings alone do not stop an export. A file that is not an Object Ontology at all stops earlier, with exit code 2 and "is not an Object Ontology file".

The export commands of the extension follow the same rule: with errors they open nothing and point you to the Problems panel.

## Still stuck?

Open an issue on the project's GitHub repository with:

- the VS Code version (`Help > About`),
- the extension version,
- a minimal `.ttl`/`.owl`/`.jsonld` file that reproduces the problem.
