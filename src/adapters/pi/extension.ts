/**
 * HoT: Pi adapter. A thin shell around src/core. One command:
 *   /hot [what to do]  pick a session (Claude Code, Codex, Pi), then say what you want about its recent chat. Empty labels the paragraphs
 *                    of the latest answer; "highlight ..." colors phrases; "explain the code that ..." finds and colors that code;
 *                    anything else is answered freely. The session is remembered, and plain text you type then goes to HoT
 *                    (start with "!" to talk to Pi's own agent; "/hot off" / "/hot on").
 *                    "/hot pick" switches, "/hot here ..." uses this Pi session, Alt+T opens the prompt box.
 *                    "/hot add" / "drop" / "solo" / "all ..." read several sessions at once.
 *                    "/hot skills" (let Claude Code and Codex send requests), "/hot plain [phrase]", "/hot terms" / "know <term>" / "forget <term|all>", "/hot auto [now]".
 *   Alt+A (Mac: Option+A)  rewrite the selected text without its jargon.
 * Inbox: other agents drop requests into ~/.hot/inbox (see bin/hot-send.mjs); this extension picks them up and shows the result here.
 * Env: HOT_MODEL="provider/id" picks a cheaper model; HOT_DEBUG=1 writes a debug log to /tmp/hot.log.
 */
import { execSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { UserMessage } from "@earendil-works/pi-ai";
import { type ExtensionAPI, type ExtensionContext, getMarkdownTheme, type Theme } from "@earendil-works/pi-coding-agent";
import { CURSOR_MARKER, type Focusable, matchesKey, Text, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { highlightText, plainSentence, sentenceRange, runFreeform, runMulti, tagText, wantsHighlight, wantsTag } from "../../core/actions.ts";
import { addTerms, forgetTerm, loadMemory, saveMemory } from "../../core/memory.ts";
import { annotateShots, itemsFromGroups, itemsFromTags } from "../../core/annotate.ts";
import { type CodeResult, explainLine, findCode, touchedFiles, wantsCode } from "../../core/code.ts";
import { installSkills } from "../../core/skills.ts";
import { readSteps } from "../../core/steps.ts";
import { beforeRequest, lastAssistant, listSessions, readMessages } from "../../core/transcripts.ts";
import type { Complete, Msg, Session, Shot, Source, Step } from "../../core/types.ts";
import { type CardData, clearSwap, type CodeCardData, codeCard, noteOf, setNote, type HighlightCardData, highlightCard, setSwap, swapsOf, tagCard, type TextCardData, textCard } from "./render.ts";

function log(msg: string) {
	if (process.env.HOT_DEBUG !== "1") return;
	try {
		fs.appendFileSync("/tmp/hot.log", `${new Date().toISOString()} ${msg}\n`);
	} catch {}
}

// ---------- remembered session ----------

const STATE_FILE = path.join(os.homedir(), ".hot", "state.json");
const INBOX = path.join(os.homedir(), ".hot", "inbox");
const PI_FILE = path.join(os.homedir(), ".hot", "pi.json");

interface State {
	session?: Session;
	/** More sessions read together with `session` ("/hot add"). */
	extras: Session[];
	listening: boolean;
}

const MAX_GROUP = 5;

function loadState(): State {
	try {
		const o = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
		const session = o?.session as Session | undefined;
		const extras = (Array.isArray(o?.extras) ? o.extras : []).filter((x: Session) => x?.path && fs.existsSync(x.path)) as Session[];
		return { session: session && fs.existsSync(session.path) ? session : undefined, extras: session ? extras : [], listening: o?.listening !== false };
	} catch {
		return { extras: [], listening: true };
	}
}

function saveState(st: State) {
	try {
		fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
		fs.writeFileSync(STATE_FILE, JSON.stringify(st));
	} catch {}
}

// ---------- model access ----------

function pickModel(ctx: ExtensionContext) {
	const spec = process.env.HOT_MODEL;
	if (spec?.includes("/")) {
		const [provider, ...rest] = spec.split("/");
		const found = (ctx.modelRegistry as any).find?.(provider, rest.join("/"));
		if (found) return found;
	}
	return ctx.model;
}

/** Pi's current model accepts pictures (its model list says so). */
const hasVision = (ctx: ExtensionContext) => !!(pickModel(ctx) as any)?.input?.includes?.("image");

const userMsg = (text: string): UserMessage => ({ role: "user", content: [{ type: "text", text }], timestamp: Date.now() });

function completer(ctx: ExtensionContext): Complete {
	return async (system, user, signal, images) => {
		const model = pickModel(ctx);
		if (!model) throw new Error("No model selected");
		const msg: any = userMsg(user);
		for (const img of images ?? []) msg.content.push({ type: "image", data: img.data, mimeType: img.mime });
		const res = await ctx.modelRegistry.complete(model, { systemPrompt: system, messages: [msg] }, { signal });
		const outText = res.content
			.filter((c: any) => c.type === "text")
			.map((c: any) => c.text)
			.join("\n");
		return outText;
	};
}

function ownLastAssistantText(ctx: ExtensionContext): string | undefined {
	const branch = ctx.sessionManager.getBranch();
	for (let i = branch.length - 1; i >= 0; i--) {
		const e: any = branch[i];
		if (e.type === "message" && e.message?.role === "assistant") {
			const text = (e.message.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n");
			if (text.trim()) return text;
		}
	}
	return undefined;
}

// ---------- session + answer picker ----------

interface Row {
	s: Session;
	snippet: string;
}
interface Picked {
	session: Session;
	/** Set in multi mode: every ticked session. */
	sessions?: Session[];
	instruction: string;
}

function age(ms: number): string {
	const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
	if (m < 60) return `${m}m ago`;
	if (m < 60 * 48) return `${Math.round(m / 60)}h ago`;
	return `${Math.round(m / 1440)}d ago`;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

class Picker implements Focusable {
	focused = false;
	private step: "session" | "prompt" = "session";
	private sel = 0;
	private filter = "";
	private chosen?: Session;
	private text = "";
	private cursor = 0;
	private ticked = new Map<string, Session>();

	/** askPrompt=false when the instruction already came from the command line. */
	constructor(
		private tui: { requestRender(): void },
		private theme: Theme,
		private done: (r: Picked | undefined) => void,
		private rows: Row[],
		private askPrompt: boolean,
		private preset: string,
		startAt?: Session,
		private multi = false,
	) {
		if (startAt) {
			this.chosen = startAt;
			this.step = "prompt";
		}
	}

	private visibleRows(): Row[] {
		const f = this.filter.toLowerCase();
		return f ? this.rows.filter((r) => `${r.s.agent} ${r.s.cwd} ${r.snippet}`.toLowerCase().includes(f)) : this.rows;
	}

	handleInput(data: string): void {
		const printable = data.length >= 1 && !data.startsWith("\x1b") && data.charCodeAt(0) >= 32;
		if (matchesKey(data, "escape")) {
			if (this.step === "prompt") this.step = "session";
			else return this.done(undefined);
		} else if (this.step === "session") {
			if (matchesKey(data, "up")) this.sel = Math.max(0, this.sel - 1);
			else if (matchesKey(data, "down")) this.sel = Math.min(Math.max(0, this.visibleRows().length - 1), this.sel + 1);
			else if (this.multi && data === " ") {
				const row = this.visibleRows()[this.sel];
				if (row) this.ticked.has(row.s.path) ? this.ticked.delete(row.s.path) : this.ticked.set(row.s.path, row.s);
			} else if (matchesKey(data, "return")) {
				const row = this.visibleRows()[this.sel];
				if (this.multi) {
					const all = this.ticked.size ? [...this.ticked.values()] : row ? [row.s] : [];
					if (all.length) return this.done({ session: all[0]!, sessions: all, instruction: "" });
				} else if (row) {
					this.chosen = row.s;
					if (!this.askPrompt) return this.done({ session: row.s, instruction: this.preset });
					this.step = "prompt";
				}
			} else if (matchesKey(data, "backspace")) {
				this.filter = this.filter.slice(0, -1);
				this.sel = 0;
			} else if (printable) {
				this.filter += data;
				this.sel = 0;
			}
		} else {
			if (matchesKey(data, "return")) return this.done({ session: this.chosen!, instruction: this.text.trim() });
			if (matchesKey(data, "backspace")) {
				if (this.cursor > 0) {
					this.text = this.text.slice(0, this.cursor - 1) + this.text.slice(this.cursor);
					this.cursor--;
				}
			} else if (matchesKey(data, "left")) this.cursor = Math.max(0, this.cursor - 1);
			else if (matchesKey(data, "right")) this.cursor = Math.min(this.text.length, this.cursor + 1);
			else if (printable) {
				this.text = this.text.slice(0, this.cursor) + data + this.text.slice(this.cursor);
				this.cursor += data.length;
			}
		}
		this.tui.requestRender();
	}

	invalidate(): void {}

	render(width: number): string[] {
		const t = this.theme as any;
		const inner = Math.max(20, width - 4);
		const lines: string[] = [];
		if (this.step === "session") {
			lines.push(
				t.bold(this.multi ? " HoT · add sessions " : " HoT · pick a session ") +
					t.fg("dim", this.multi ? " ↑↓ move · Space tick · Enter add · Esc close" : " ↑↓ move · type to filter · Enter select · Esc close"),
			);
			lines.push(`${t.fg("accent", "filter ›")} ${this.filter}${this.focused ? CURSOR_MARKER : ""}`);
			lines.push("");
			const rows = this.visibleRows();
			if (!rows.length) lines.push(t.fg("dim", "  no sessions match"));
			const start = Math.max(0, Math.min(this.sel - 5, rows.length - 12));
			rows.slice(start, start + 12).forEach((r, i) => {
				const live = Date.now() - r.s.mtimeMs < 10 * 60000 ? t.fg("success", "●") : t.fg("dim", "○");
				const box = this.multi ? (this.ticked.has(r.s.path) ? "[x] " : "[ ] ") : "";
				const text = `${box}${live} ${r.s.agent.padEnd(6)} ${path.basename(r.s.cwd).slice(0, 18).padEnd(18)} ${age(r.s.mtimeMs).padEnd(8)} ${r.snippet}`;
				lines.push(start + i === this.sel ? t.bg("selectedBg", t.bold(`▸ ${text}`)) : `  ${text}`);
			});
		} else {
			const s = this.chosen!;
			lines.push(t.bold(` HoT · ${s.agent} · ${path.basename(s.cwd)} `) + t.fg("dim", " Enter run · Esc switch session"));
			lines.push(t.fg("dim", " What should I do with its recent chat? e.g. “explain the latest answer”, “rewrite it more naturally”, “translate to Vietnamese”."));
			lines.push(t.fg("dim", " Empty = label the paragraphs of the latest answer."));
			lines.push("");
			const at = this.text[this.cursor] ?? " ";
			const cur = this.focused ? `${CURSOR_MARKER}\x1b[7m${at}\x1b[27m` : at;
			lines.push(t.fg("accent", "› ") + this.text.slice(0, this.cursor) + cur + this.text.slice(this.cursor + 1));
		}
		const box = (x: string) => `│ ${truncateToWidth(x, inner, "")}${" ".repeat(Math.max(0, inner - visibleWidth(x)))} │`;
		return [t.fg("accent", `┌${"─".repeat(width - 2)}┐`), ...lines.map(box), t.fg("accent", `└${"─".repeat(width - 2)}┘`)];
	}
}

// ---------- clipboard ----------

function readClipboard(): string {
	for (const c of ["pbpaste", "wl-paste -n", "xclip -selection clipboard -o"]) {
		try {
			const out = execSync(c, { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] });
			if (out.trim()) return out.trim();
		} catch {}
	}
	return "";
}

// ---------- extension ----------

/** The tool had other names before ("taki", then "tax"): keep what it remembered. */
function migrate() {
	const now = path.join(os.homedir(), ".hot");
	for (const name of [".tax", ".taki"]) {
		const old = path.join(os.homedir(), name);
		try {
			if (!fs.existsSync(now) && fs.existsSync(old)) fs.renameSync(old, now);
		} catch {}
	}
}

export default function (pi: ExtensionAPI) {
	migrate();
	let auto = true;
	let lastTagged = "";
	let lastCtx: ExtensionContext | undefined;
	let watcher: fs.FSWatcher | undefined;
	let draining: Promise<void> = Promise.resolve();
	const initial = loadState();
	let sticky: Session | undefined = initial.session;
	let extras: Session[] = initial.extras;
	let listening = initial.listening;
	// Plain typing goes to HoT only after /hot was used in this Pi, so a Pi opened for something else is left alone.
	let engaged = false;
	const capturing = () => listening && engaged;
	/** The Pi that takes requests from other agents: the one /hot was last used in. */
	const owner = (): number | undefined => {
		try {
			const pid = Number(JSON.parse(fs.readFileSync(PI_FILE, "utf8")).pid);
			process.kill(pid, 0);
			return pid;
		} catch {
			return undefined;
		}
	};
	const claim = () => {
		engaged = true;
		try {
			fs.mkdirSync(INBOX, { recursive: true });
			fs.writeFileSync(PI_FILE, JSON.stringify({ pid: process.pid, pane: process.env.HERDR_PANE_ID ?? null, startedAt: Date.now() }));
		} catch {}
	};
	const persist = () => saveState({ session: sticky, extras, listening });
	const group = (): Session[] => (sticky ? [sticky, ...extras] : []);
	const mem = loadMemory();
	const learn = (terms: string[]) => {
		if (terms.length) addTerms(mem, terms);
		saveMemory(mem);
	};

	type Badge = { kind: "none" } | { kind: "ready" } | { kind: "working"; what: string } | { kind: "error"; msg: string };

	/** A colored state badge above the editor: which session /hot is bound to and what it is doing. */
	const setBadge = (ctx: ExtensionContext, b: Badge) => {
		if (!ctx.hasUI) return;
		const g = group();
		const where = g.length > 1 ? `${g.length} sessions: ${g.map((x) => path.basename(x.cwd)).join(", ")}`.slice(0, 70) : sticky ? `${sticky.agent} · ${path.basename(sticky.cwd)}` : "";
		ctx.ui.setStatus("HoT", undefined);
		ctx.ui.setWidget("HoT", (_tui, theme) => {
			const t = theme as any;
			const pill = (bg: string, fg: string, text: string) => t.bg(bg, t.fg(fg, t.bold(` ${text} `)));
			const head = pill("toolPendingBg", "accent", "HOT");
			let line: string;
			if (b.kind === "working") line = `${head} ${pill("toolPendingBg", "warning", `◌ ${b.what.toUpperCase()}`)} ${t.fg("muted", where)}`;
			else if (b.kind === "error") line = `${head} ${pill("toolErrorBg", "error", "✗ ERROR")} ${t.fg("muted", b.msg.slice(0, 80))}`;
			else if (b.kind === "none" || !sticky) line = `${head} ${pill("toolPendingBg", "muted", "○ NO SESSION")} ${t.fg("dim", "/hot <what to do> to pick one")}`;
			else if (capturing()) line = `${head} ${pill("toolSuccessBg", "success", "● LISTENING")} ${t.fg("muted", where)} ${t.fg("dim", "· type to ask about it · ! = normal Pi · /hot off · /hot pick · /hot add")}`;
			else line = `${head} ${pill("toolPendingBg", "warning", "◐ PAUSED")} ${t.fg("muted", where)} ${t.fg("dim", "· typing goes to Pi · /hot on to listen · /hot <what to do>")}`;
			return new Text(line, 1, 0);
		});
	};

	const showSticky = (ctx: ExtensionContext) => setBadge(ctx, sticky ? { kind: "ready" } : { kind: "none" });

	let lastHl: HighlightCardData | undefined;
	let plainBusy = false;
	/** A phrase was clicked (or picked): its sentence is shown again in place, rewritten without it. Picking it again puts the original back. */
	async function plainFlow(ctx: ExtensionContext | undefined, plain: string, offset: number, term: string) {
		if (!ctx || plainBusy) return;
		const [a, b] = sentenceRange(plain, offset);
		if (swapsOf(plain).some((x) => x.start === a)) return clearSwap(plain, a);
		const original = plain.slice(a, b);
		setSwap(plain, { start: a, end: b, original, text: original, state: "busy", note: "" });
		plainBusy = true;
		try {
			const r = await withBusy(ctx, "plain", () => plainSentence(completer(ctx), plain, term, original));
			if (!r.rewrite) setSwap(plain, { start: a, end: b, original, text: `${original} ⚠ cannot say it without "${term}": ${r.note}`, state: "cannot", note: r.note });
			else if (r.same) setSwap(plain, { start: a, end: b, original, text: r.rewrite, state: "same", note: r.note });
			else setSwap(plain, { start: a, end: b, original, text: `${r.rewrite} ⚠ meaning may differ: ${r.note}`, state: "differs", note: r.note });
		} catch (e: any) {
			clearSwap(plain, a);
			ctx.ui.notify(`plain failed: ${String(e?.message ?? e)}`, "error");
		} finally {
			plainBusy = false;
		}
	}

	/** Show WORKING while fn runs, then READY again (or ERROR). */
	async function withBusy<T>(ctx: ExtensionContext, what: string, fn: () => Promise<T>): Promise<T> {
		setBadge(ctx, { kind: "working", what });
		try {
			const r = await fn();
			showSticky(ctx);
			return r;
		} catch (e: any) {
			setBadge(ctx, { kind: "error", msg: String(e?.message ?? e) });
			throw e;
		}
	}

	pi.on("session_start", async (_e, ctx) => {
		lastCtx = ctx;
		showSticky(ctx);
		startInbox(ctx);
	});
	pi.on("session_shutdown", async () => stopInbox());

	// cards saved by earlier versions used the "taki-" prefix: both are drawn
	for (const id of ["hot", "taki"]) {
		pi.registerEntryRenderer<CardData>(`${id}-card`, (entry, _opts, theme) => tagCard(entry.data, theme));
		pi.registerEntryRenderer<HighlightCardData>(`${id}-highlight`, (entry, _opts, theme) => highlightCard(entry.data, theme, (term, start, plain) => void plainFlow(lastCtx, plain, start, term)));
		pi.registerEntryRenderer<CodeCardData>(`${id}-code`, (entry, _opts, theme) => codeCard(entry.data, theme, (code, line, instruction) => void lineFlow(lastCtx, code, line, instruction)));
		pi.registerEntryRenderer<TextCardData>(`${id}-text`, (entry, _opts, theme) => textCard(entry.data, theme, getMarkdownTheme()));
	}

	async function tagAndAppend(ctx: ExtensionContext, text: string, source?: Source, session?: Session) {
		let steps: Step[] = [];
		try {
			steps = session ? readSteps(session) : [];
		} catch {}
		// pictures are sent only if the model accepts images, and drawn only if the terminal could show them
		const vision = hasVision(ctx);
		const { tags, terms } = await withBusy(ctx, "tagging", () => tagText(completer(ctx), text, { steps, glossary: mem.glossary, vision }));
		log(`tagged ${tags.length} tags (text ${text.length} chars, ${steps.length} steps, ${steps.filter((s) => s.image).length} images, vision=${vision})`);
		if (tags.length) {
			let shots: Shot[] = [];
			try {
				shots = annotateShots(itemsFromTags(tags), steps);
			} catch (e: any) {
				log(`annotate failed: ${e?.message ?? e}`);
			}
			learn(terms);
			pi.appendEntry<CardData>("hot-card", { tags, source, shots });
		}
		return tags.length;
	}

	pi.on("agent_settled", async (_event, ctx) => {
		const text = ownLastAssistantText(ctx);
		log(`agent_settled auto=${auto} hasUI=${ctx.hasUI} textLen=${text?.length ?? -1} same=${text === lastTagged}`);
		if (!auto || !ctx.hasUI || !text || text === lastTagged || text.length < 300) return;
		lastTagged = text;
		try {
			await tagAndAppend(ctx, text);
		} catch (e: any) {
			log(`auto tag failed: ${e?.message ?? e}`);
		}
	});

	/** This Pi session as messages, so "/hot here ..." works without reading a file. */
	function ownMessages(ctx: ExtensionContext): Msg[] {
		const out: Msg[] = [];
		for (const e of ctx.sessionManager.getBranch() as any[]) {
			const role = e.type === "message" ? e.message?.role : undefined;
			if (role !== "user" && role !== "assistant") continue;
			const c = e.message.content;
			const text = typeof c === "string" ? c : (c ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n");
			if (text.trim()) out.push({ role, text });
		}
		return out;
	}

	/** "Explain the code that makes X": show that code, its lines colored by purpose. */
	async function codeFlow(ctx: ExtensionContext, instruction: string, session?: Session) {
		const cwd = session?.cwd ?? ctx.cwd;
		ctx.ui.notify(`Looking for the code in ${path.basename(cwd)}…`, "info");
		try {
			const touched = session ? touchedFiles(session) : [];
			const { result, looked } = await withBusy(ctx, "reading code", () => findCode(completer(ctx), instruction, cwd, touched));
			const source = session ? sourceOf(session, readMessages(session)) : undefined;
			log(`code: ${touched.length} edited files, looked at ${looked.join(", ")}, found=${!!result}`);
			if (result) pi.appendEntry<CodeCardData>("hot-code", { instruction, code: result, source });
			else pi.appendEntry<TextCardData>("hot-text", { action: instruction, text: looked.length ? `I could not find that code. Files I looked at: ${looked.join(", ")}` : "I found no source files to look at in that project folder.", source });
		} catch (e: any) {
			ctx.ui.notify(`Failed: ${e?.message ?? e}`, "error");
		}
	}

	let lineBusy = false;
	/** A code line was clicked: explain it under the line; clicking again removes the explanation. */
	async function lineFlow(ctx: ExtensionContext | undefined, code: CodeResult, line: number, instruction: string) {
		if (!ctx || lineBusy) return;
		if (noteOf(code, line)) return setNote(code, line, undefined);
		lineBusy = true;
		setNote(code, line, "…");
		try {
			const text = await withBusy(ctx, "plain", () => explainLine(completer(ctx), code, line, instruction));
			setNote(code, line, text || undefined);
		} catch (e: any) {
			setNote(code, line, undefined);
			ctx.ui.notify(`explain failed: ${String(e?.message ?? e)}`, "error");
		} finally {
			lineBusy = false;
		}
	}

	/** Run one request: tag the latest answer, or do what the instruction says with the recent chat. */
	async function run(ctx: ExtensionContext, msgs: Msg[], instruction: string, session?: Session, fromAgent = false) {
		lastCtx = ctx;
		if (wantsCode(instruction)) return codeFlow(ctx, instruction, session);
		const source = session ? sourceOf(session, msgs) : undefined;
		const lastText = [...msgs].reverse().find((m) => m.role === "assistant")?.text;
		if (!lastText) return ctx.ui.notify("No assistant message in that session", "error");
		ctx.ui.notify(wantsTag(instruction) ? "Tagging…" : `${instruction.slice(0, 40)}…`, "info");
		try {
			if (wantsTag(instruction)) {
				if (!(await tagAndAppend(ctx, lastText, source, fromAgent ? undefined : session))) ctx.ui.notify("Nothing worth tagging (too short?)", "info");
			} else if (wantsHighlight(instruction)) {
				let steps: Step[] = [];
				try {
					steps = session && !fromAgent ? readSteps(session) : [];
				} catch {}
				const h = await withBusy(ctx, "highlight", () =>
					highlightText(completer(ctx), lastText, instruction, { memory: mem, sessionId: session?.id ?? "local", steps, vision: hasVision(ctx) }),
				);
				saveMemory(mem);
				let shots: Shot[] = [];
				try {
					shots = annotateShots(itemsFromGroups(h.groups), steps);
				} catch (e: any) {
					log(`annotate failed: ${e?.message ?? e}`);
				}
				if (h.groups.length) {
					lastHl = { instruction, plain: h.plain, groups: h.groups, spans: h.spans, source, shots };
					pi.appendEntry<HighlightCardData>("hot-highlight", lastHl);
				}
				else ctx.ui.notify("Nothing to highlight for that request", "info");
			} else {
				const ans = await withBusy(ctx, instruction.slice(0, 24) || "working", () => runFreeform(completer(ctx), msgs, instruction, { glossary: mem.glossary }));
				if (ans.text) {
					learn(ans.terms);
					pi.appendEntry<TextCardData>("hot-text", { action: instruction, text: ans.text, source });
				}
				else ctx.ui.notify("Empty result", "error");
			}
		} catch (e: any) {
			ctx.ui.notify(`Failed: ${e?.message ?? e}`, "error");
		}
	}

	/** One request over every session in the group. */
	async function runGroup(ctx: ExtensionContext, instruction: string) {
		lastCtx = ctx;
		const all = group().filter((x) => fs.existsSync(x.path));
		const parts = all.map((x) => ({ s: x, label: `${x.agent} · ${path.basename(x.cwd)}`, msgs: readMessages(x) })).filter((p) => p.msgs.length);
		if (!parts.length) return ctx.ui.notify("No messages in the selected sessions", "error");
		ctx.ui.notify(`${parts.length} sessions: ${instruction.slice(0, 40) || "summarize"}…`, "info");
		try {
			const ans = await withBusy(ctx, `${parts.length} sessions`, () => runMulti(completer(ctx), parts, instruction, { glossary: mem.glossary }));
			if (!ans.text) return ctx.ui.notify("Empty result", "error");
			learn(ans.terms);
			const label = `${parts.length} sessions: ${parts.map((p) => path.basename(p.s.cwd)).join(", ")}`;
			pi.appendEntry<TextCardData>("hot-text", { action: instruction || "summarize", text: ans.text, source: { agent: parts[0]!.s.agent, cwd: parts[0]!.s.cwd, id: "", snippet: "", label } });
		} catch (e: any) {
			ctx.ui.notify(`Failed: ${e?.message ?? e}`, "error");
		}
	}

	/** Plain text or "/hot all": the whole group when several sessions are set, otherwise the one session. */
	async function ask(ctx: ExtensionContext, instruction: string) {
		if (!sticky) return;
		if (extras.length && !wantsCode(instruction)) return runGroup(ctx, instruction);
		const msgs = readMessages(sticky);
		return run(ctx, msgs, instruction, sticky);
	}

	const rowsFor = (list: Session[]): Row[] => list.map((x) => ({ s: x, snippet: oneLine(lastAssistant(x)?.text ?? "").slice(0, 80) }));

	async function addFlow(ctx: ExtensionContext) {
		const have = new Set(group().map((x) => x.path));
		const rows = rowsFor(listSessions({ limit: 20 }).filter((x) => !have.has(x.path)));
		if (!rows.length) return ctx.ui.notify("No other sessions found", "info");
		const picked = await ctx.ui.custom<Picked | undefined>((tui, theme, _kb, done) => new Picker(tui, theme, done, rows, false, "", undefined, true), {
			overlay: true,
			overlayOptions: { width: "90%", maxHeight: "70%", anchor: "center" },
		});
		if (!picked) return;
		for (const x of picked.sessions ?? [picked.session]) {
			if (group().length >= MAX_GROUP) {
				ctx.ui.notify(`At most ${MAX_GROUP} sessions at once`, "info");
				break;
			}
			if (!sticky) sticky = x;
			else extras.push(x);
		}
		persist();
		showSticky(ctx);
		ctx.ui.notify(`Reading ${group().length} session${group().length > 1 ? "s" : ""}. Ask anything, or /hot drop to remove one.`, "info");
	}

	async function dropFlow(ctx: ExtensionContext) {
		if (!group().length) return ctx.ui.notify("No sessions set", "info");
		const picked = await ctx.ui.custom<Picked | undefined>((tui, theme, _kb, done) => new Picker(tui, theme, done, rowsFor(group()), false, "", undefined, false), {
			overlay: true,
			overlayOptions: { width: "90%", maxHeight: "70%", anchor: "center" },
		});
		if (!picked) return;
		if (sticky?.path === picked.session.path) sticky = extras.shift();
		else extras = extras.filter((x) => x.path !== picked.session.path);
		persist();
		showSticky(ctx);
	}

	const sourceOf = (s: Session, msgs: Msg[]): Source => {
		const last = [...msgs].reverse().find((m) => m.role === "assistant");
		return { agent: s.agent, cwd: s.cwd, id: s.id, snippet: oneLine(last?.text ?? "").slice(0, 80) };
	};

	/** Pick (or reuse) a session and an instruction, then run. */
	async function tagFlow(ctx: ExtensionContext, instruction: string, forcePick: boolean) {
		// the remembered session still exists? (it may have been deleted)
		if (sticky && !fs.existsSync(sticky.path)) sticky = undefined;
		const reuse = sticky && !forcePick;
		let session = reuse ? sticky : undefined;
		if (!reuse || !instruction) {
			const rows: Row[] = listSessions({ limit: 15 }).map((s) => ({ s, snippet: oneLine(lastAssistant(s)?.text ?? "").slice(0, 80) }));
			if (!rows.length) return ctx.ui.notify("No sessions found", "error");
			const picked = await ctx.ui.custom<Picked | undefined>(
				(tui, theme, _kb, done) => new Picker(tui, theme, done, rows, !instruction, instruction, reuse ? sticky : undefined),
				{ overlay: true, overlayOptions: { width: "90%", maxHeight: "70%", anchor: "center" } },
			);
			if (!picked) return;
			session = picked.session;
			instruction = picked.instruction;
		}
		if (!session) return;
		if (!sticky || sticky.path !== session.path) {
			sticky = session;
			persist();
			showSticky(ctx);
		}
		const msgs = readMessages(session);
		await run(ctx, msgs, instruction, session);
	}

	pi.registerCommand("hot", {
		description: 'Say what to do with a session\'s recent chat. Remembers the session; "/hot pick" switches, "/hot here" uses this one',
		handler: async (args, ctx) => {
			claim();
			showSticky(ctx);
			let instruction = args.trim();
			// automatic tags on Pi's own answers: "/hot auto" switches them, "/hot auto now" tags the last one
			if (/^auto$/i.test(instruction)) {
				auto = !auto;
				return ctx.ui.notify(`Automatic tags ${auto ? "on" : "off"}`, "info");
			}
			if (/^auto now$/i.test(instruction)) {
				const text = ownLastAssistantText(ctx);
				if (!text) return ctx.ui.notify("No assistant message yet", "error");
				ctx.ui.notify("Tagging…", "info");
				try {
					lastTagged = text;
					if (!(await tagAndAppend(ctx, text))) ctx.ui.notify("Nothing worth tagging (too short?)", "info");
				} catch (e: any) {
					ctx.ui.notify(`Tagging failed: ${e?.message ?? e}`, "error");
				}
				return;
			}
			if (/^skills$/i.test(instruction)) {
				try {
					return ctx.ui.notify(`${installSkills().join(" · ")}. Start a new agent session to use it.`, "info");
				} catch (e: any) {
					return ctx.ui.notify(`Could not install the skill: ${e?.message ?? e}`, "error");
				}
			}
			if (/^here\b/i.test(instruction)) {
				instruction = instruction.replace(/^here\b\s*/i, "");
				return run(ctx, ownMessages(ctx), instruction);
			}
			if (/^(on|off)$/i.test(instruction)) {
				listening = instruction.toLowerCase() === "on";
				persist();
				showSticky(ctx);
				return ctx.ui.notify(listening ? "HoT is listening: plain text asks about the remembered session" : "HoT paused: plain text goes to Pi", "info");
			}
			if (/^add$/i.test(instruction)) return addFlow(ctx);
			if (/^drop$/i.test(instruction)) return dropFlow(ctx);
			if (/^solo$/i.test(instruction)) {
				extras = [];
				persist();
				showSticky(ctx);
				return ctx.ui.notify("Back to one session", "info");
			}
			if (/^all\b/i.test(instruction)) {
				if (!sticky) return ctx.ui.notify("No session yet: /hot add", "error");
				return runGroup(ctx, instruction.replace(/^all\b\s*/i, ""));
			}
			const plainCmd = instruction.match(/^plain\b\s*(.*)$/i);
			if (plainCmd) {
				if (!lastHl) return ctx.ui.notify("Highlight something first, then /hot plain", "error");
				const terms = [...new Set(lastHl.spans.map((sp) => lastHl!.plain.slice(sp.start, sp.end)))];
				const want = plainCmd[1]!.trim();
				const term = terms.find((t) => t.toLowerCase() === want.toLowerCase()) ?? (want ? terms.find((t) => t.toLowerCase().includes(want.toLowerCase())) : undefined) ?? (want ? undefined : await ctx.ui.select("Which phrase, without it?", terms));
				if (!term) return want ? ctx.ui.notify(`"${want}" is not highlighted. Highlighted: ${terms.join(", ")}`, "error") : undefined;
				const sp = lastHl.spans.find((x) => lastHl!.plain.slice(x.start, x.end) === term)!;
				return plainFlow(ctx, lastHl.plain, sp.start, term);
			}
			if (/^terms$/i.test(instruction)) return ctx.ui.notify(mem.glossary.length ? `Already explained: ${mem.glossary.join(", ")}` : "No terms explained yet", "info");
			const know = instruction.match(/^know\s+(.+)/i);
			if (know) {
				addTerms(mem, know[1]!.split(/[,|]/));
				saveMemory(mem);
				return ctx.ui.notify("Marked as known", "info");
			}
			const forget = instruction.match(/^forget\s+(.+)/i);
			if (forget) {
				const n = forgetTerm(mem, forget[1]!);
				saveMemory(mem);
				return ctx.ui.notify(n ? `Forgot ${n} term${n > 1 ? "s" : ""}: it will be explained again` : "That term was not in the list", "info");
			}
			const pick = /^(pick|switch)\b/i.test(instruction);
			if (pick) instruction = instruction.replace(/^(pick|switch)\b\s*/i, "");
			await tagFlow(ctx, instruction, pick);
		},
	});

	pi.on("input", async (event, ctx) => {
		if (!capturing() || !sticky || !ctx.hasUI || event.source !== "interactive" || event.streamingBehavior) return { action: "continue" as const };
		const text = event.text.trim();
		if (!text || text.startsWith("/")) return { action: "continue" as const };
		if (text.startsWith("!")) return { action: "transform" as const, text: text.replace(/^!\s*/, "") };
		if (!fs.existsSync(sticky.path)) {
			sticky = undefined;
			persist();
			showSticky(ctx);
			return { action: "continue" as const };
		}
		void ask(ctx, text);
		return { action: "handled" as const };
	});

	// ---------- inbox: requests from other agents (Claude Code skill, Codex...) ----------

	function drain() {
		draining = draining
			.then(async () => {
				const takenBy = owner();
				if (takenBy && takenBy !== process.pid) return;
				let names: string[] = [];
				try {
					names = fs.readdirSync(INBOX).filter((f) => f.endsWith(".json")).sort();
				} catch {}
				for (const n of names) {
					const fp = path.join(INBOX, n);
					let req: any;
					try {
						req = JSON.parse(fs.readFileSync(fp, "utf8"));
					} catch {}
					try {
						fs.unlinkSync(fp);
					} catch {}
					const ctx = lastCtx;
					if (!req || !ctx) continue;
					const session = req.session as Session | undefined;
					if (!session || !fs.existsSync(session.path)) {
						ctx.ui.notify("HoT: request has no valid session", "error");
						continue;
					}
					engaged = true;
					sticky = session;
					extras = extras.filter((x) => x.path !== session.path);
					persist();
					showSticky(ctx);
					const instruction = String(req.instruction ?? "").trim();
					ctx.ui.notify(`HoT ← ${session.agent}: ${instruction.slice(0, 60) || "tag"}`, "info");
					log(`inbox request from ${session.agent}: ${instruction.slice(0, 80)}`);
					// the agent's latest turn is the one that sent this request: read the chat as it was before it.
					// Tool evidence is skipped, since the latest turn would only show the send command.
					const msgs = beforeRequest(readMessages(session), Number(req.createdAt) || undefined);
					await run(ctx, msgs, instruction, session, true);
				}
			})
			.catch((e) => log(`inbox error: ${e?.message ?? e}`));
	}

	function startInbox(ctx: ExtensionContext) {
		if (!ctx.hasUI || watcher) return;
		try {
			fs.mkdirSync(INBOX, { recursive: true });
			if (!owner()) fs.writeFileSync(PI_FILE, JSON.stringify({ pid: process.pid, pane: process.env.HERDR_PANE_ID ?? null, startedAt: Date.now() }));
			watcher = fs.watch(INBOX, () => drain());
			drain(); // anything that arrived while Pi was not running
		} catch (e: any) {
			log(`inbox start failed: ${e?.message ?? e}`);
		}
	}

	function stopInbox() {
		watcher?.close();
		watcher = undefined;
		try {
			if (owner() === process.pid) fs.unlinkSync(PI_FILE);
		} catch {}
	}

	pi.registerShortcut("alt+t", {
		description: "HoT: say what to do with the remembered session's recent chat",
		handler: async (ctx) => (claim(), tagFlow(ctx, "", false)),
	});

	/**
	 * Rewrite any selected passage without its jargon. When the passage is inside the latest highlight card it is replaced right there
	 * (click it to undo); text from anywhere else cannot be edited in place (Pi owns its chat), so the result is added as a card.
	 */
	async function rewriteSelection(ctx: ExtensionContext, selected: string) {
		let selection = selected;
		if (plainBusy) return;
		const hl = lastHl;
		// the selection may have line breaks where Pi wrapped the text, so match word by word
		const words = selection.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
		const found = hl && words.length ? new RegExp(words.join("\\s+")).exec(hl.plain) : null;
		const at = found ? found.index : -1;
		if (found) selection = found[0];
		const context = hl && at >= 0 ? hl.plain : (ownLastAssistantText(ctx) ?? lastTagged ?? "");
		const ALL = "every jargon or technical term";
		plainBusy = true;
		try {
			if (hl && at >= 0) {
				const end = at + selection.length;
				for (const x of swapsOf(hl.plain)) if (x.start < end && x.end > at) clearSwap(hl.plain, x.start);
				setSwap(hl.plain, { start: at, end, original: selection, text: selection, state: "busy", note: "" });
				try {
					const r = await withBusy(ctx, "plain", () => plainSentence(completer(ctx), context, ALL, selection));
					const kept = { start: at, end, original: selection };
					if (!r.rewrite) setSwap(hl.plain, { ...kept, text: `${selection} ⚠ cannot rewrite it: ${r.note}`, state: "cannot", note: r.note });
					else if (r.same) setSwap(hl.plain, { ...kept, text: r.rewrite, state: "same", note: r.note });
					else setSwap(hl.plain, { ...kept, text: `${r.rewrite} ⚠ meaning may differ: ${r.note}`, state: "differs", note: r.note });
				} catch (e: any) {
					clearSwap(hl.plain, at);
					throw e;
				}
				return;
			}
			const r = await withBusy(ctx, "plain", () => plainSentence(completer(ctx), context, ALL, selection));
			const verdict = !r.rewrite ? `⚠ cannot rewrite it: ${r.note}` : r.same ? "✓ same meaning" : `⚠ meaning may differ: ${r.note}`;
			pi.appendEntry<TextCardData>("hot-text", { action: "plain: selected text", text: [`> ${selection}`, "", r.rewrite || "_(no plain version)_", "", verdict].join("\n") });
		} catch (e: any) {
			ctx.ui.notify(`plain failed: ${String(e?.message ?? e)}`, "error");
		} finally {
			plainBusy = false;
		}
	}

	// Select any text with the mouse (Pi copies it to the clipboard on release), then press alt+a to ask about it.
	// Extensions do not see mouse events (Pi handles them first), so there is no automatic hint after selecting.
	pi.registerShortcut("alt+a", {
		description: "HoT: rewrite the text you just selected (or copied) without its jargon. On a Mac: Option+A",
		handler: async (ctx) => {
			const selection = readClipboard();
			if (!selection) return ctx.ui.notify("Select some text with the mouse first", "info");
			await rewriteSelection(ctx, selection);
		},
	});
	// On a Mac, Option+A types "å" instead of sending Alt, unless the terminal is set to "Option as Meta". Treat that "å" as the shortcut,
	// but only when the input box is empty, so typing an å inside a sentence still works.
	let unwatchKeys: (() => void) | undefined;
	pi.on("session_start", async (_e, ctx) => {
		unwatchKeys?.();
		if (process.platform !== "darwin") return;
		unwatchKeys = ctx.ui.onTerminalInput((data) => {
			if (data !== "å" || ctx.ui.getEditorText().trim()) return undefined;
			const selection = readClipboard();
			if (!selection) return undefined;
			void rewriteSelection(ctx, selection);
			return { consume: true };
		});
	});
	pi.on("session_shutdown", async () => unwatchKeys?.());
}
