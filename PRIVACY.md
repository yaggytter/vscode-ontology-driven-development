# Privacy Notice

[日本語](PRIVACY.ja.md)

Effective date: August 9, 2026

Ontology-Driven Development is designed to work locally. The extension does not collect or transmit telemetry, ontology contents, file paths, search queries, SPARQL queries or their results, diagram edits, or account identifiers to a service operated by this project.

## Data processed locally

To provide its features, the extension reads the ontology document open in VS Code and builds an in-memory graph. The graph is sent only to the extension's own VS Code webview for rendering. Diagram edits are processed locally and, after validation, are written to the document you opened.

SPARQL queries you run from the diagram are executed inside the extension host on your machine, against an in-memory copy of the open document, using the bundled [Comunica](https://comunica.dev/) engine. The query text, the ontology it runs against, and the results stay on your machine. The extension does not query remote SPARQL endpoints and does not resolve `owl:imports` or other external IRIs over the network. A JSON-LD `@context` or `@import` that points to a URL is not fetched either: the document shows a parse error instead, and the context has to be written inline.

The `oont` command-line tool also runs entirely on your machine. It reads the files and directories you pass to it and those that they name: the paths in `oont.config.yaml`, and the ontology that a questions file is about. It also checks whether the `source` files of requirements exist. `oont commits`, `oont check --commits`, `oont impact` with a commit range, `oont slice --changed` and `oont review-context` read the history of your local Git repository. It prints its results to your terminal or writes them to the file you name with `-o`, makes no network requests, and sends no telemetry.

Object Ontology exports (agent tool definitions, the LLM context summary, Turtle, and the state diagram) are generated locally and opened as untitled documents in your editor. The extension does not send them, or anything else, to an AI model or service; where you paste or save them is up to you.

Dragged node positions and view preferences may be stored in VS Code workspace state. They remain under VS Code's storage controls and can be removed by uninstalling the extension and clearing its stored data or by using a fresh VS Code profile.

## Network access

The extension runtime does not make extension-owned network requests. Installing or updating it through the VS Code Marketplace, opening links in documentation or the explanation behind a diagnostic code in the Problems panel, synchronizing VS Code settings, or using a remotely hosted workspace may involve Microsoft, GitHub, your remote-workspace provider, or your organization under their own privacy terms. Those actions are outside this project's data collection.

The `oont` CLI does not make network requests either. Installing it from the npm registry (or cloning the repository from GitHub) involves npm or GitHub under their own privacy terms.

## Logs and reports

Diagnostic messages may appear locally in VS Code's Output or developer tools. They are not uploaded automatically. If you submit an issue, you choose what to share with GitHub and this project's maintainers. Remove confidential ontology content, paths, and personal information before posting.

## Changes and questions

Material changes to this notice will be recorded in the repository. For a privacy question, open a GitHub issue without including private data. Report suspected unintended disclosure through the private process in [SECURITY.md](SECURITY.md).

As of the review for version 0.11.0, the extension does not contain extension-owned HTTP request code, an external analytics SDK, user identifier storage, ontology uploads to a backend, or forwarding of edit activity to an external log.
