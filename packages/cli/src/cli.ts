import { readFileSync } from "node:fs";
import { join } from "node:path";
import { asksForHelp, EXIT_OK, EXIT_USAGE, UsageError, type CliIo } from "./args";
import { checkCommand } from "./check";
import { commitsCommand } from "./commits";
import { exportCommand } from "./export";
import { coverageCommand, traceCommand } from "./rootChecks";
import { impactCommand } from "./impact";
import { questionsCommand } from "./questions";
import { reviewContextCommand } from "./reviewContext";
import { sliceCommand } from "./slice";
import { validateCommand } from "./validate";

/**
 * `oont`: validate Object Ontology files and export them, outside VS Code
 * (P1 spec 6). Works on local files only — no network access, no telemetry.
 */

export type { CliIo } from "./args";

const USAGE = `Usage:
  oont validate <path>... [--format text|json] [--strict]
  oont trace    <path>... --code <path>... [--test <path>...]
                [--format text|json] [--strict]
  oont coverage <path>... [--code <path>...] [--test <path>...]
                [--results <file>...] [--format text|json] [--strict]
  oont commits  <range> --ontology <file> --code <path>... [--since <commit>]
                [--fail-on none]
                [--format text|json]
  oont check    [--config <file>] [--commits <range>] [--format text|json]
  oont impact   <old-file> <new-file> [--code <path>...]
                [--fail-on breaking|tools|untraced|requirements]...
                [--format text|json]
  oont impact   <base>..<head> --ontology <file> [the same options]
  oont questions <questions-file>... [--format text|json]
  oont review-context <base>..<head> --ontology <file> [--code <path>...]
                [--since <commit>] [-o <out>]
  oont export tools   <file> [--actions <name>,...] [-o <out>]
  oont export summary <file> [-o <out>]
  oont export turtle  <file> [-o <out>]
  oont export states  <file> [--type <ObjectType.property>] [-o <out>]
  oont export cases   <file> [--actions <name>,...] [-o <out>]
  oont slice    <file> <name>... [--requirement <id>]...
                [--changed <base>..<head>] [--objects]
                [--format yaml|summary] [-o <out>]
  oont [<command>] --help
  oont --version

validate  Checks *.oont.yaml, *.oont.yml and *.oont.json files. A directory is
          searched recursively, skipping node_modules and dot directories.
          Exit code 0: no errors (with --strict: no warnings either),
          1: errors (with --strict: or warnings), 2: usage or file problems.
          Info, such as a namespace that two files share, never fails.
trace     Checks the ontologies against the Ontology: comments in the code
          under --code (e.g. "// Ontology: actionTypes.borrowItem"). Every
          action type needs a comment in its code and one in a test file
          (*.test.*, *.spec.*, test/ ...); a missing one is a warning. A
          comment naming an element of no ontology is an error. Files under
          --test count as test files whatever their names are. Ontologies
          are found as validate finds them, and the exit codes are the same.
coverage  Checks that each validation's requirement IDs are named, with the
          action type's API name, on a line of the test files whose
          Ontology: comments name the action (for example a test named
          "REQ-002 borrowItem: rejects ..."). A validation with an id needs
          its own name instead, as in "borrowItem/onLoan". A missing name is
          a warning.
          With --results, reads JUnit XML files that your tests wrote and
          looks for the names in the tests that passed; each example needs one
          too, named as in export cases. It does not run the tests.
          Other options and exit codes are as for trace.
commits   Checks Git commits in <range> (e.g. origin/main..HEAD; merges are
          skipped). A commit that changes a --code path needs an Ontology:
          trailer: "none", or elements (actionTypes.x, ...) that were in
          --ontology before the commit, plus Requirements: with IDs from its
          registry. Exit code 1 for any problem, 2 for Git or usage problems.
check     Runs validate, trace, coverage, a comparison of exported files,
          questions and commits, as oont.config.yaml in the current directory
          says. commits runs only with --commits <range>. All of them run even when one
          fails, and what did not run is listed. Exit code 2: a check could
          not run or the configuration is wrong, else 1: a check found
          problems. It runs no tests and writes no files.
impact    Lists what a change of the ontology reaches: the changed elements, the
          action types affected and why, their requirements, the places in the
          code under --code that name them, and the changed agent tools. For a
          Git range, compares <head> with the commit where it left <base>.
          Marks what breaks existing data or agents that use the old tools,
          and follows elements with renamedFrom. Exit code 0 also when there
          is impact. Exit code 1: something named with --fail-on applies
          (breaking: such a mark; tools: an agent tool changed; untraced: no
          comment in the code names an affected action type; requirements: a
          requirement of the registry changed or is gone). Exit code 2: a
          version has errors, or for Git and usage problems.
questions Asks what you ask after every change, such as "which actions can
          change an amount of money?", and compares with the answers that a
          person confirmed in the same file. New, gone or changed elements, a
          name that the ontology does not have, and a question without an
          answer all give exit code 1. It shows what to write, but never
          writes to the file. Exit code 2: a file cannot be read.
review-context
          Writes Markdown for reviewing <base>..<head> against the ontology:
          commits and trailers, the named elements as written at <head>,
          their requirements, commits that claim Ontology: none, what the
          ontology change reaches, and the diffs. No LLM is called; an agent
          does the review.
export    Writes the agent tool definitions, the LLM context summary or the
          Turtle (RDF) projection, exactly as the VS Code extension does.
          "states" draws a Mermaid diagram of how actions change each
          property that allowedFrom names (with --type, only that one).
          "cases" writes the examples as JSON that tests of your code can run:
          the data before, the input, and what to expect.
          Nothing is written when the file has errors. The tools are the action
          types that agents may call (see callers); --actions keeps only the
          named ones, in tools and cases.
slice     Writes only what belongs to the named elements (API names, or
          actionTypes.reserveRoom) or requirements, as an ontology of its own
          or as a summary. For reading a large ontology: the source stays the
          only place to edit. Types that only show who the other side is are
          there in part. --changed starts from the elements that a Git range
          changed, as impact finds them, and reads the file at <head>.
          --objects adds example objects and examples. Exit code
          2: an unknown name, or a file with errors.
`;

const defaultIo: CliIo = {
  cwd: process.cwd(),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

type Command = (args: readonly string[], io: CliIo) => number | Promise<number>;

const COMMANDS: ReadonlyMap<string, Command> = new Map<string, Command>([
  ["validate", validateCommand],
  ["trace", traceCommand],
  ["coverage", coverageCommand],
  ["commits", commitsCommand],
  ["check", checkCommand],
  ["impact", impactCommand],
  ["questions", questionsCommand],
  ["review-context", reviewContextCommand],
  ["export", exportCommand],
  ["slice", sliceCommand],
]);

// Ontology: objectTypes.ValidationRun, actionTypes.exportOntology, actionTypes.exportReviewContext (REQ-051)
export async function main(argv: readonly string[], io: CliIo = defaultIo): Promise<number> {
  try {
    const [command, ...rest] = argv;
    const run = command === undefined ? undefined : COMMANDS.get(command);
    if (run) {
      if (asksForHelp(rest)) {
        io.stdout(USAGE);
        return EXIT_OK;
      }
      return await run(rest, io);
    }
    switch (command) {
      case "--help":
      case "-h":
        io.stdout(USAGE);
        return EXIT_OK;
      case "--version":
      case "-v":
        io.stdout(`${packageVersion()}\n`);
        return EXIT_OK;
      case undefined:
        throw new UsageError("Missing command.");
      default:
        throw new UsageError(`Unknown command "${command}".`);
    }
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`oont: ${error.message}\n\n${USAGE}`);
      return EXIT_USAGE;
    }
    io.stderr(`oont: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT_USAGE;
  }
}

function packageVersion(): string {
  const manifest = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8")) as { version: string };
  return manifest.version;
}
