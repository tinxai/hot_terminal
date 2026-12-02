/**
 * Read other agents' session files (Claude Code, Codex, Pi). Read-only.
 * Only the tail of a file is read, so cost does not grow with conversation length.
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Agent, Msg, Session } from "./types.ts";

const TAIL_BYTES = 4 * 1024 * 1024;
const HEAD_BYTES = 256 * 1024;

function readTail(file: string, bytes = TAIL_BYTES): string[] {
	const fd = fs.openSync(file, "r");
	try {
		const size = fs.fstatSync(fd).size;
		const start = Math.max(0, size - bytes);
		const buf = Buffer.alloc(size - start);
		fs.readSync(fd, buf, 0, buf.length, start);
		const lines = buf.toString("utf8").split("\n");
		if (start > 0) lines.shift(); // first line is probably cut in half
		return lines.filter(Boolean);
	} finally {
		fs.closeSync(fd);
	}
}

function readFirstLine(file: string): string {
	const fd = fs.openSync(file, "r");
	try {
		const buf = Buffer.alloc(HEAD_BYTES);
		const n = fs.readSync(fd, buf, 0, buf.length, 0);
		const s = buf.toString("utf8", 0, n);
		const i = s.indexOf("\n");
		return i < 0 ? s : s.slice(0, i);
	} finally {
		fs.closeSync(fd);
	}
}

function parse(line: string): any | undefined {
	try {
		return JSON.parse(line);
	} catch {
		return undefined;
	}
}

// ---------- finding files ----------

function dirs(p: string): string[] {
	try {
		return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(p, d.name));
	} catch {
		return [];
	}
}

function jsonlIn(dir: string): string[] {
	try {
		return fs.readdirSync(dir).filter((f) => f.endsWith(".jsonl")).map((f) => path.join(dir, f));
	} catch {
		return [];
	}
}

function candidateFiles(home: string): { agent: Agent; file: string }[] {
	const out: { agent: Agent; file: string }[] = [];
	// Claude Code: ~/.claude/projects/<encoded-cwd>/<session>.jsonl (sub-agent runs live deeper, skipped)
	for (const d of dirs(path.join(home, ".claude", "projects"))) for (const f of jsonlIn(d)) out.push({ agent: "claude", file: f });
	// Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
	for (const y of dirs(path.join(home, ".codex", "sessions")))
		for (const m of dirs(y)) for (const d of dirs(m)) for (const f of jsonlIn(d)) out.push({ agent: "codex", file: f });
	// Pi: ~/.pi/agent/sessions/<encoded-cwd>/<time>_<id>.jsonl (mission runs live deeper, skipped)
	for (const d of dirs(path.join(home, ".pi", "agent", "sessions"))) for (const f of jsonlIn(d)) out.push({ agent: "pi", file: f });
	return out;
}

function sessionInfo(agent: Agent, file: string, mtimeMs: number): Session | undefined {
	try {
		if (agent === "codex") {
			const o = parse(readFirstLine(file));
			const p = o?.payload;
			if (o?.type !== "session_meta" || !p) return undefined;
			// helper runs Codex starts on its own (approval review, sub-agents) are not a chat the user had
			if (p.source?.subagent) return undefined;
			return { agent, id: String(p.id ?? p.session_id ?? path.basename(file)), path: file, cwd: String(p.cwd ?? ""), mtimeMs };
		}
		if (agent === "pi") {
			const o = parse(readFirstLine(file));
			if (o?.type !== "session") return undefined;
			return { agent, id: String(o.id ?? path.basename(file)), path: file, cwd: String(o.cwd ?? ""), mtimeMs };
		}
		// claude: cwd and sessionId are on every user/assistant line
		for (const line of readTail(file, 512 * 1024).reverse()) {
			const o = parse(line);
			if (o?.cwd && o?.sessionId) return { agent, id: String(o.sessionId), path: file, cwd: String(o.cwd), mtimeMs };
		}
	} catch {}
	return undefined;
}

export interface ListOptions {
	limit?: number;
	home?: string;
	agents?: Agent[];
}

/** Most recently modified sessions across agents, newest first. */
export function listSessions(opts: ListOptions = {}): Session[] {
	const home = opts.home ?? os.homedir();
	const want = new Set<Agent>(opts.agents ?? ["claude", "codex", "pi"]);
	const files = candidateFiles(home)
		.filter((c) => want.has(c.agent))
		.map((c) => ({ ...c, mtimeMs: safeMtime(c.file) }))
		.sort((a, b) => b.mtimeMs - a.mtimeMs);
	const out: Session[] = [];
	for (const c of files) {
		const s = sessionInfo(c.agent, c.file, c.mtimeMs);
		if (s) out.push(s);
		if (out.length >= (opts.limit ?? 20)) break;
	}
	return out;
}

function safeMtime(f: string): number {
	try {
		return fs.statSync(f).mtimeMs;
	} catch {
		return 0;
	}
}

// ---------- reading messages ----------

function textOf(content: unknown, types: string[]): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.filter((b: any) => b && types.includes(b.type) && typeof b.text === "string")
		.map((b: any) => b.text)
		.join("\n")
		.trim();
}

function claudeMsg(o: any): Msg | undefined {
	// isMeta: text Claude Code adds by itself, such as a skill's instructions
	if (o?.isSidechain || o?.isMeta) return undefined;
	if (o?.type === "assistant") {
		const text = textOf(o.message?.content, ["text"]);
		return text ? { role: "assistant", text, ts: o.timestamp } : undefined;
	}
	if (o?.type === "user") {
		const c = o.message?.content;
		if (Array.isArray(c) && c.some((b: any) => b?.type === "tool_result")) return undefined;
		const text = textOf(c, ["text"]);
		return text ? { role: "user", text, ts: o.timestamp } : undefined;
	}
	return undefined;
}

function codexMsg(o: any): Msg | undefined {
	if (o?.type !== "response_item" || o.payload?.type !== "message") return undefined;
	const role = o.payload.role;
	if (role === "assistant") {
		const text = textOf(o.payload.content, ["output_text"]);
		return text ? { role, text, ts: o.timestamp } : undefined;
	}
	if (role === "user") {
		const text = textOf(o.payload.content, ["input_text"]);
		// Codex injects environment/instruction blocks as user messages; skip those
		if (!text || /^\s*<(environment_context|user_instructions|permissions|skill)/.test(text)) return undefined;
		return { role, text, ts: o.timestamp };
	}
	return undefined;
}

function piMsg(o: any): Msg | undefined {
	if (o?.type !== "message") return undefined;
	const role = o.message?.role;
	if (role !== "assistant" && role !== "user") return undefined;
	const text = textOf(o.message.content, ["text"]);
	return text ? { role, text, ts: o.timestamp } : undefined;
}

const EXTRACT: Record<Agent, (o: any) => Msg | undefined> = { claude: claudeMsg, codex: codexMsg, pi: piMsg };

/** Messages from the tail of a session, oldest first. */
export function readMessages(session: Session, opts: { bytes?: number } = {}): Msg[] {
	const extract = EXTRACT[session.agent];
	const out: Msg[] = [];
	for (const line of readTail(session.path, opts.bytes)) {
		const o = parse(line);
		const m = o && extract(o);
		if (m) out.push(m);
	}
	return out;
}

export function lastAssistant(session: Session): Msg | undefined {
	const ms = readMessages(session);
	for (let i = ms.length - 1; i >= 0; i--) if (ms[i]!.role === "assistant") return ms[i];
	return undefined;
}

/** The chat as it was before the user turn that sent a request at `createdAt` (ms), so the sending itself is left out. */
export function beforeRequest(msgs: Msg[], createdAt?: number): Msg[] {
	if (!createdAt) return msgs;
	let i = msgs.length - 1;
	while (i >= 0 && !(msgs[i]!.role === "user" && msgs[i]!.ts && Date.parse(msgs[i]!.ts!) <= createdAt)) i--;
	while (i > 0 && msgs[i - 1]!.role === "user") i--;
	const before = msgs.slice(0, Math.max(0, i));
	return before.some((m) => m.role === "assistant") ? before : msgs;
}
