/**
 * "Explain the code that makes X": find that code in what the agent edited (or in its project folder), and group its lines by purpose.
 * The model only picks a file, a line range and the groups; the code shown is copied from the file, so it cannot be made up.
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Complete, Session } from "./types.ts";

export interface CodeGroup {
	label: string;
	meaning: string;
	/** Line numbers in the file. */
	lines: number[];
}
export interface CodeResult {
	/** Path relative to the project folder. */
	file: string;
	start: number;
	lines: string[];
	groups: CodeGroup[];
	/** Files whose content was sent to the model. */
	sent: string[];
}

const CODE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|scala|sh|sql|html|css|scss|vue|svelte|md|ya?ml|toml|json)$/i;
/** Never read these, whatever the model asks for. */
const SECRET = /(^|\/)(\.env[^/]*|\.netrc|\.npmrc|id_[a-z0-9]+|[^/]*(secret|credential|password|token|apikey|api_key|private[_-]?key)[^/]*\.(json|ya?ml|toml|txt|env)|[^/]*\.(pem|key|p12|pfx|keystore))$/i;
const SKIP_DIR = new Set(["node_modules", ".git", "dist", "build", "target", "venv", ".venv", "__pycache__", ".next", "vendor"]);
const MAX_FILE = 200_000;
const MAX_SENT = 60_000;
const MAX_RANGE = 60;

export function wantsCode(instruction: string): boolean {
	return /\b(code|source code)\b|đoạn mã|mã nguồn|dòng lệnh nào|hàm nào/i.test(instruction);
}

/** The file as a path inside `cwd`, or undefined when it is outside, a secret, not source text, or too big. */
export function safeFile(cwd: string, file: string): string | undefined {
	try {
		const root = fs.realpathSync(cwd);
		const real = fs.realpathSync(path.resolve(root, file));
		const rel = path.relative(root, real);
		if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) return undefined;
		if (SECRET.test(rel) || !CODE_EXT.test(rel) || rel.split(path.sep).some((p) => SKIP_DIR.has(p))) return undefined;
		const st = fs.statSync(real);
		return st.isFile() && st.size <= MAX_FILE ? rel : undefined;
	} catch {
		return undefined;
	}
}

/** Files the agent wrote or edited in this session, newest first. */
export function touchedFiles(session: Session): string[] {
	let text: string;
	try {
		const buf = fs.readFileSync(session.path);
		text = buf.subarray(Math.max(0, buf.length - 4 * 1024 * 1024)).toString("utf8");
	} catch {
		return [];
	}
	const seen: string[] = [];
	const add = (f: unknown) => {
		if (typeof f !== "string") return;
		const rel = safeFile(session.cwd, f.trim());
		if (!rel) return;
		const i = seen.indexOf(rel);
		if (i >= 0) seen.splice(i, 1);
		seen.unshift(rel);
	};
	for (const line of text.split("\n")) {
		let o: any;
		try {
			o = JSON.parse(line);
		} catch {
			continue;
		}
		const content = o?.message?.content;
		if (Array.isArray(content))
			for (const b of content) {
				if (b?.type === "tool_use" && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) add(b.input?.file_path); // Claude Code
				if (b?.type === "toolCall" && /^(edit|write)$/i.test(b.name)) add(b.arguments?.path ?? b.arguments?.file_path); // Pi
			}
		const p = o?.payload; // Codex: file names are in the apply_patch text
		if (p && /tool_call|function_call$/.test(String(p.type))) {
			const patch = String(p.input ?? p.arguments ?? "").replace(/\\n/g, "\n");
			for (const m of patch.matchAll(/^\*\*\* (?:Add|Update) File: (.+?)\s*$/gm)) add(m[1]!.replace(/\\+$/, ""));
		}
	}
	return seen;
}

/** Source files of the project (git's list when it is a repository). */
export function projectFiles(cwd: string, limit = 400): string[] {
	let all: string[] = [];
	try {
		all = execFileSync("git", ["-C", cwd, "ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000, maxBuffer: 8 * 1024 * 1024 }).split("\n").filter(Boolean);
	} catch {
		const walk = (dir: string, depth: number) => {
			if (depth > 4 || all.length > limit * 2) return;
			for (const e of fs.readdirSync(path.join(cwd, dir), { withFileTypes: true })) {
				if (e.name.startsWith(".") || SKIP_DIR.has(e.name)) continue;
				const rel = path.join(dir, e.name);
				if (e.isDirectory()) walk(rel, depth + 1);
				else all.push(rel);
			}
		};
		try {
			walk("", 0);
		} catch {}
	}
	return all.filter((f) => safeFile(cwd, f)).slice(0, limit);
}

export const CODE_SYSTEM = `A developer asks about some code, often code a coding agent wrote that they do not understand.
You get numbered source files. Find the part that does what they ask about.
Reply with JSON only:
{"found":true,"file":"<path exactly as given>","start":<first line>,"end":<last line>,"groups":[{"label":"2-4 words","meaning":"one short plain sentence","lines":[<line numbers>]}]}
or {"found":false} if none of these files does it. Do not guess.
Rules: one file; at most ${MAX_RANGE} lines; 2 to 5 groups, in the order they happen; each line in at most one group; skip lines that are only brackets.
Write labels and meanings in the language of the request, for someone who does not know the jargon.`;

export const PICK_SYSTEM = `From a list of file paths, pick up to 3 that most likely contain the code the developer asks about.
Reply with JSON only: {"files":["path"]}. Use paths exactly as listed. {"files":[]} if none is plausible.`;

const json = (raw: string): any => {
	try {
		return JSON.parse(raw.match(/\{[\s\S]*\}/)![0]);
	} catch {
		return undefined;
	}
};

function numbered(cwd: string, files: string[]): { text: string; sent: string[] } {
	let text = "";
	const sent: string[] = [];
	for (const f of files) {
		const body = fs.readFileSync(path.join(cwd, f), "utf8").split("\n").map((l, i) => `${i + 1}\t${l}`).join("\n");
		if (text.length + body.length > MAX_SENT && sent.length) break;
		text += `=== ${f} ===\n${body.slice(0, MAX_SENT)}\n\n`;
		sent.push(f);
	}
	return { text, sent };
}

/** Check the model's answer against the real file; undefined when it does not fit. */
export function parseCode(raw: string, cwd: string, sent: string[]): Omit<CodeResult, "sent"> | undefined {
	const o = json(raw);
	if (!o?.found || !sent.includes(o.file)) return undefined;
	const all = fs.readFileSync(path.join(cwd, o.file), "utf8").split("\n");
	const start = Math.max(1, Math.floor(Number(o.start)));
	const end = Math.min(all.length, start + MAX_RANGE - 1, Math.floor(Number(o.end)));
	if (!(end >= start)) return undefined;
	const used = new Set<number>();
	const groups: CodeGroup[] = [];
	for (const g of Array.isArray(o.groups) ? o.groups.slice(0, 5) : []) {
		const lines = (Array.isArray(g?.lines) ? g.lines : []).map(Number).filter((n: number) => Number.isInteger(n) && n >= start && n <= end && !used.has(n));
		if (!lines.length) continue;
		for (const n of lines) used.add(n);
		groups.push({ label: String(g.label ?? "").slice(0, 40), meaning: String(g.meaning ?? "").slice(0, 200), lines });
	}
	return groups.length ? { file: o.file, start, lines: all.slice(start - 1, end), groups } : undefined;
}

export async function findCode(complete: Complete, request: string, cwd: string, touched: string[], signal?: AbortSignal): Promise<{ result?: CodeResult; looked: string[] }> {
	const looked: string[] = [];
	const search = async (files: string[]) => {
		if (!files.length) return undefined;
		const { text, sent } = numbered(cwd, files);
		looked.push(...sent);
		const found = parseCode(await complete(CODE_SYSTEM, `Request: ${request}\n\n${text}`, signal), cwd, sent);
		return found ? { ...found, sent: [...looked] } : undefined;
	};
	// 1) what the agent edited; 2) otherwise ask which project files to open
	let result = await search(touched.slice(0, 6));
	if (!result) {
		const rest = projectFiles(cwd).filter((f) => !looked.includes(f));
		if (rest.length) {
			const picked = json(await complete(PICK_SYSTEM, `Request: ${request}\n\nFiles:\n${rest.join("\n")}`, signal))?.files;
			result = await search((Array.isArray(picked) ? picked : []).filter((f: any) => rest.includes(f)).slice(0, 3));
		}
	}
	return { result, looked };
}

export const LINE_SYSTEM = `Explain one line of code to someone who does not know the language well, using the surrounding lines only as context.
Two short sentences at most, plain words, no jargon, in the language of the request. Reply with the explanation only.`;

export async function explainLine(complete: Complete, code: CodeResult, line: number, request: string, signal?: AbortSignal): Promise<string> {
	const context = code.lines.map((l, i) => `${code.start + i}\t${l}`).join("\n");
	return (await complete(LINE_SYSTEM, `Request: ${request}\n\nFile ${code.file}:\n${context}\n\nExplain line ${line}.`, signal)).trim().replace(/\s+/g, " ");
}
