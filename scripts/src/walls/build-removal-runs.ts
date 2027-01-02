// Builds what `bun run walls` is asked for in each job of the nightly removal: to take out each
// feature and effect, and to add a kind of fight.
export function buildRemovalRuns(folders: ReadonlyArray<string>): Array<string> {
  return [...folders.map((folder) => `--delete ${folder} --journeys`), '--add-kind'];
}
