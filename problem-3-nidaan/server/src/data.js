import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url)), FILES = ["feeders", "areas", "metrics"];
export const REAL = path.resolve(here, "../../ml/out"), DEMO = path.resolve(here, "../demo-data");
export function loadData(dir) { const d = dir || (FILES.every((f) => fs.existsSync(path.join(REAL, `${f}.json`))) ? REAL : DEMO); return { dir: d, ...Object.fromEntries(FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(d, `${f}.json`), "utf8"))])) }; }
