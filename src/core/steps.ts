/**
 * What the agent actually did in its latest turn: tool calls and their results, read from the session file.
 * Used to point a claim ("tests pass") at the step that backs it. Read-only.
 */
import * as fs from "node:fs";
import type { Agent, Session, Step } from "./types.ts";

const TAIL = 4 * 1024 * 1024;
const MAX_STEPS = 40;

function lines(file: string): any[] {
	const fd = fs.openSync(file, "r");
	try {
		const size = fs.fstatSync(fd).size;
		const start = Math.max(0, size - TAIL);
		const buf = Buffer.alloc(size - start);
		fs.readSync(fd, buf, 0, buf.length, start);
		const rows = buf.toString("utf8").split("\n");
		if (start > 0) rows.shift();
		return rows.filter(Boolean).map((l) => {
			try {
				return JSON.parse(l);
			} catch {
				return undefined;
			}
		}).filter(Boolean);
	} finally {
		fs.closeSync(fd);
	}
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

function kindOf(tool: string, input: string): Step["kind"] {
	const t = tool.toLowerCase();
	if (/^(bash|shell|exec|exec_command|run|local_shell)$/.test(t)) return /apply_patch/.test(input) ? "edit" : "run";
	if (/(edit|write|patch|notebookedit)/.test(t)) return "edit";
	if (/^(read|view|cat)$/.test(t)) return "read";
	if (/(grep|glob|find|ls|search)/.test(t)) return "search";
	return "other";
}

function textOfOutput(x: unknown): string {
	if (typeof x === "string") return x;
	if (Array.isArray(x)) return x.map((b: any) => (typeof b === "string" ? b : b?.text ?? "")).join("\n");
	return "";
}

function summarize(tool: string, input: any): string {
	if (typeof input === "string") {
		// Codex wraps shell commands in a small script: text(await tools.exec_command({cmd:"..."}))
		const m = input.match(/\bcmd:\s*"((?:[^"\\]|\\.)*)"/);
		let cmd = m?.[1];
		try {
			if (cmd) cmd = JSON.parse(`"${cmd}"`);
		} catch {}
		return oneLine(cmd ?? input).slice(0, 110);
	}
	const v = input?.command ?? input?.cmd ?? input?.file_path ?? input?.path ?? input?.pattern ?? input?.query ?? input?.url ?? "";
	return oneLine(typeof v === "string" ? v : JSON.stringify(v)).slice(0, 110) || tool;
}

function tailOf(out: string): string {
	// Codex returns {"output":"...","exit_code":0,...} as text
	if (out.trimStart().startsWith("{")) {
		try {
			const o = JSON.parse(out.slice(out.indexOf("{")));
			if (typeof o?.output === "string") out = o.output + (o.exit_code ? `\nexit code ${o.exit_code}` : "");
		} catch {}
	}
	return out.length > 400 ? out.slice(-400) : out;
}

/** Steps of the latest turn (everything after the last real user message), oldest first. */
export function readSteps(session: Session): Step[] {
	const agent: Agent = session.agent;
	let steps: Step[] = [];
	const byId = new Map<string, Step>();
	const add = (id: string, tool: string, input: any) => {
		const summary = summarize(tool, input);
		const st: Step = { kind: kindOf(tool, typeof input === "string" ? input : JSON.stringify(input ?? "")), tool, summary, output: "", failed: false };
		steps.push(st);
		byId.set(id, st);
	};
	const finish = (id: string, out: string, failed: boolean) => {
		const st = byId.get(id);
		if (!st) return;
		st.output = tailOf(out);
		st.failed = failed || /\b(exit code|exited with|status)[: ]+[1-9]\d*\b/i.test(out.slice(0, 200));
	};
	for (const o of lines(session.path)) {
		if (agent === "claude") {
			if (o.isSidechain) continue;
			const c = o.message?.content;
			if (o.type === "user" && !(Array.isArray(c) && c.some((b: any) => b?.type === "tool_result")) && (typeof c === "string" ? c.trim() : Array.isArray(c) && c.some((b: any) => b?.type === "text" && b.text?.trim()))) {
				steps = [];
				byId.clear();
			}
			if (!Array.isArray(c)) continue;
			for (const b of c) {
				if (b?.type === "tool_use") add(b.id, String(b.name), b.input);
				else if (b?.type === "tool_result") finish(b.tool_use_id, textOfOutput(b.content), !!b.is_error);
			}
		} else if (agent === "codex") {
			const p = o.payload;
			if (o.type !== "response_item" || !p) continue;
			if (p.type === "message" && p.role === "user") {
				const text = textOfOutput(p.content);
				if (text && !/^\s*<(environment_context|user_instructions|permissions)/.test(text)) {
					steps = [];
					byId.clear();
				}
			} else if (p.type === "function_call") {
				let args: any = p.arguments;
				try {
					args = JSON.parse(p.arguments);
				} catch {}
				add(p.call_id, String(p.name), args);
			} else if (p.type === "custom_tool_call") add(p.call_id, String(p.name), p.input);
			else if (p.type === "function_call_output" || p.type === "custom_tool_call_output") finish(p.call_id, textOfOutput(p.output), false);
		} else {
			const m = o.message;
			if (o.type !== "message" || !m) continue;
			if (m.role === "user") {
				steps = [];
				byId.clear();
			} else if (m.role === "assistant" && Array.isArray(m.content)) {
				for (const b of m.content) if (b?.type === "toolCall") add(b.id, String(b.name), b.arguments);
			} else if (m.role === "toolResult") finish(m.toolCallId, textOfOutput(m.content), !!m.isError);
		}
	}
	return steps.slice(-MAX_STEPS);
}

const ICON: Record<Step["kind"], string> = { run: "$", edit: "✎", read: "◧", search: "⌕", other: "•" };

/** One line for the card: what ran and the last line of what it printed. Built by code, never by the model. */
export function stepLine(s: Step): string {
	const last = s.output.split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "";
	const res = s.kind === "run" && last ? ` → ${last.slice(0, 60)}` : "";
	return `${ICON[s.kind]} ${s.summary.slice(0, 70)}${res}${s.failed ? "  (failed)" : ""}`;
}

/** Compact list for a prompt. */
export function stepsForPrompt(steps: Step[]): string {
	return steps
		.map((s, i) => {
			const last = s.output.split("\n").map((l) => l.trim()).filter(Boolean).slice(-2).join(" | ").slice(0, 140);
			return `[${i + 1}] ${s.kind}: ${s.summary.slice(0, 100)}${last ? ` → ${last}` : ""}${s.failed ? " (failed)" : ""}`;
		})
		.join("\n");
}
