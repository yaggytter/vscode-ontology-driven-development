// Run by `prepack` in packages/core and packages/cli, with the package as
// the current directory. npm packs only the package directory, so copy the
// workspace LICENSE into it (the copies are gitignored), and remove dist/ so
// that the build that follows leaves no stale files to publish.
import { copyFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
copyFileSync(resolve(repoRoot, "LICENSE"), resolve(process.cwd(), "LICENSE"));
rmSync(resolve(process.cwd(), "dist"), { recursive: true, force: true });
