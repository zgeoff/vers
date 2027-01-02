import { readToyFolders } from '../walls/read-toy-folders';

// Prints, as JSON, what `bun run walls` is asked for in each job of the nightly removal: to take out
// each feature and effect, and to add a kind of fight.
const removals = readToyFolders('.').map((folder) => `--delete ${folder} --journeys`);

console.log(JSON.stringify([...removals, '--add-kind']));
