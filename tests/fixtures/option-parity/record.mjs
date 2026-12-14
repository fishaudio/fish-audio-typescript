// Prints the parity table's requests for one build: node record.mjs <path to dist/esm/index.js>
import { pathToFileURL } from "node:url";
import { record } from "./cases.mjs";

const sdk = await import(pathToFileURL(process.argv[2]).href);
process.stdout.write(`${JSON.stringify(await record(sdk), null, 2)}\n`);
