#!/usr/bin/env node
/** Copy the taki skill into Claude Code and Codex, filling in where taki lives. Usage: npm run skills */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const template = fs.readFileSync(path.join(root, "skills", "taki", "SKILL.md"), "utf8");

for (const agent of ["claude", "codex"]) {
	const home = path.join(os.homedir(), `.${agent}`);
	if (!fs.existsSync(home)) {
		console.log(`${agent}: ${home} not found, skipped`);
		continue;
	}
	const dir = path.join(home, "skills", "taki");
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, "SKILL.md"), template.replaceAll("{{TAKI_DIR}}", root).replaceAll("{{AGENT}}", agent));
	console.log(`${agent}: installed ${path.join(dir, "SKILL.md")}`);
}
