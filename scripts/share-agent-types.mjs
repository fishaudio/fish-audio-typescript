import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The types of client.agents are large and the same in both builds, so the package
// ships them once. The CommonJS copy is the one kept: an ES module declaration may
// import types from CommonJS, but not the other way round without an import attribute.
writeFileSync(join(root, "dist", "esm", "agents", "types.d.ts"), 'export type * from "../../cjs/agents/types.js";\n');
