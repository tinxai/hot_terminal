/** Copy the HoT skill into Claude Code and Codex, filling in where HoT is installed. */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

/** One line per agent: where the skill went, or why it was skipped. */
export function installSkills(home = os.homedir(), root = ROOT): string[] {
	const template = fs.readFileSync(path.join(root, "skills", "hot", "SKILL.md"), "utf8");
	return ["claude", "codex"].map((agent) => {
		const base = path.join(home, `.${agent}`);
		if (!fs.existsSync(base)) return `${agent}: not found, skipped`;
		const dir = path.join(base, "skills", "hot");
		fs.mkdirSync(dir, { recursive: true });
		fs.writeFileSync(path.join(dir, "SKILL.md"), template.replaceAll("{{HOT_DIR}}", root).replaceAll("{{AGENT}}", agent));
		return `${agent}: skill installed`;
	});
}
