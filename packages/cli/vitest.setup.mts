/**
 * A Git hook that runs in a linked worktree sets GIT_DIR and GIT_INDEX_FILE.
 * The tests make repositories of their own and commit to them; with those
 * variables, they would commit to the repository being pushed instead.
 */
for (const name of Object.keys(process.env)) {
  if (name.startsWith("GIT_")) {
    delete process.env[name];
  }
}
