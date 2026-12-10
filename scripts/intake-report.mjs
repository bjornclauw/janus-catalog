// Print the issue comment for a submission result.
//   node scripts/intake-report.mjs --result result.json [--pr-url URL]     (no --result: generic crash message)
import fs from "node:fs";
import { renderReport } from "./intake-lib.mjs";

const args = process.argv.slice(2);
const get = flag => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const file = get("--result");
if (!file || !fs.existsSync(file)) {
  console.log("### The check could not finish\n\nSomething went wrong on our side while checking this submission. A maintainer has been asked to look. You do not need to change anything yet.");
} else {
  console.log(renderReport(JSON.parse(fs.readFileSync(file, "utf8")), { prUrl: get("--pr-url") ?? "" }));
}
