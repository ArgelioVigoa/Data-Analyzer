import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { execFileSync } from "node:child_process";

const roots = ["src", "assets"];
const files = [];
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (entry.isFile() && path.endsWith(".js")) files.push(path);
  }
}
for (const root of roots) walk(root);
files.sort();
for (const file of files) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}
process.stdout.write(`Syntax OK: ${files.length} JavaScript files checked.\\n`);
