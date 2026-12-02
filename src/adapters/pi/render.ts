/** Card rendering for the Pi adapter. Pure functions of (data, theme), so they can also be rendered outside Pi (README images). */
import * as fs from "node:fs";
import * as path from "node:path";
import { Box, type Component, getCapabilities, Image, Markdown, Text, type TuiMouseEvent, type TuiMouseEventResult, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import type { HlGroup, Span } from "../../core/actions.ts";
import type { CodeResult } from "../../core/code.ts";
import { halfBlocks, type Placed } from "../../core/annotate.ts";
import type { Kind, Shot, Source, Tag } from "../../core/types.ts";

export interface CardData {
	tags: Tag[];
	source?: Source;
	shots?: Shot[];
}
export interface HighlightCardData {
	instruction: string;
	plain: string;
	groups: HlGroup[];
	spans: Span[];
	source?: Source;
	shots?: Shot[];
}
export interface TextCardData {
	action: string;
	text: string;
	source?: Source;
}

export const KINDS: Record<Kind, { icon: string; fg: string; bg: string }> = {
	steps: { icon: "▸", fg: "accent", bg: "toolPendingBg" },
	result: { icon: "!", fg: "warning", bg: "toolPendingBg" },
	conclusion: { icon: "✓", fg: "success", bg: "toolSuccessBg" },
	problem: { icon: "✗", fg: "error", bg: "toolErrorBg" },
	decision: { icon: "◆", fg: "accent", bg: "toolPendingBg" },
	info: { icon: "•", fg: "muted", bg: "toolPendingBg" },
};

// ---------- highlight colors ----------

// One color per group of phrases that mean the same thing (256-color backgrounds, bright text).
export const PALETTE = [
	{ bg: 25, fg: 255 }, // blue
	{ bg: 130, fg: 255 }, // orange
	{ bg: 28, fg: 255 }, // green
	{ bg: 91, fg: 255 }, // purple
	{ bg: 124, fg: 255 }, // red
	{ bg: 30, fg: 255 }, // teal
];
export const paint = (group: number, text: string) => {
	const c = PALETTE[group % PALETTE.length]!;
	return `\x1b[48;5;${c.bg}m\x1b[38;5;${c.fg}m${text}\x1b[39m\x1b[49m`;
};
export const NUM = ["①", "②", "③", "④", "⑤", "⑥"];

/** Character offset of `plain` under the pointer, given the text wrapped to `width` columns; x, y are local to the text. */
export function offsetAt(plain: string, width: number, x: number, y: number): number | undefined {
	const lines = wrapTextWithAnsi(plain, Math.max(1, width));
	let cursor = 0;
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!;
		const trimmed = line.trim();
		if (!trimmed) continue;
		const start = plain.indexOf(trimmed, cursor);
		if (start < 0) continue;
		cursor = start + trimmed.length;
		if (i !== y) continue;
		let col = line.length - line.trimStart().length;
		for (let k = 0; k < trimmed.length; k++) {
			col += visibleWidth(trimmed[k]!);
			if (x < col) return start + k;
		}
		return undefined;
	}
	return undefined;
}

// ---------- a sentence shown again without a phrase, in place ----------

export interface Swap {
	/** The sentence in the original passage. */
	start: number;
	end: number;
	original: string;
	/** What to show instead (the original while the model is working). */
	text: string;
	state: "busy" | "same" | "differs" | "cannot";
	note: string;
}
const swapStore = new Map<string, Swap[]>();
export const swapsOf = (plain: string): Swap[] => swapStore.get(plain) ?? [];
export function setSwap(plain: string, sw: Swap) {
	swapStore.set(plain, [...swapsOf(plain).filter((x) => x.start !== sw.start), sw].sort((a, b) => a.start - b.start));
}
export function clearSwap(plain: string, start: number) {
	swapStore.set(plain, swapsOf(plain).filter((x) => x.start !== start));
}

export interface View {
	text: string;
	/** Spans in the displayed text; `os` is where the span starts in the original passage. */
	spans: (Span & { os: number })[];
	marks: { start: number; end: number; swap: Swap }[];
}

/** The passage as displayed: every swapped sentence replaced by its new text, other spans moved to match. */
export function viewOf(plain: string, spans: Span[], swaps: Swap[]): View {
	let text = "";
	let pos = 0;
	const out: View["spans"] = [];
	const marks: View["marks"] = [];
	const copy = (from: number, to: number) => {
		const off = text.length - from;
		for (const sp of spans) if (sp.start >= from && sp.end <= to) out.push({ ...sp, start: sp.start + off, end: sp.end + off, os: sp.start });
		text += plain.slice(from, to);
	};
	for (const sw of swaps) {
		copy(pos, sw.start);
		const st = text.length;
		text += sw.text;
		marks.push({ start: st, end: text.length, swap: sw });
		pos = sw.end;
	}
	copy(pos, plain.length);
	return { text, spans: out, marks };
}

const swapLook = (state: Swap["state"], x: string) =>
	state === "busy" ? `\x1b[2m${x} …\x1b[22m` : state === "same" ? `\x1b[3m\x1b[38;5;114m${x} ✓\x1b[0m` : state === "differs" ? `\x1b[3m\x1b[38;5;214m${x}\x1b[0m` : `\x1b[3m\x1b[38;5;214m${x}\x1b[0m`;

function paintedView(v: View): string {
	const parts = [
		...v.spans.map((sp) => ({ start: sp.start, end: sp.end, f: (x: string) => paint(sp.group, x) })),
		...v.marks.map((m) => ({ start: m.start, end: m.end, f: (x: string) => swapLook(m.swap.state, x) })),
	].sort((a, b) => a.start - b.start);
	let out = "";
	let pos = 0;
	for (const p of parts) {
		out += v.text.slice(pos, p.start) + p.f(v.text.slice(p.start, p.end));
		pos = p.end;
	}
	return out + v.text.slice(pos);
}

/** Called when a colored phrase is clicked; `start` is where the phrase starts in the original passage. */
export type TermClick = (term: string, start: number, plain: string) => void;

/** The highlighted passage. A left click on a colored phrase asks for its sentence without it, shown in place; a click on that sentence puts the original back. */
class ClickableText implements Component {
	private readonly plain: string;
	private readonly spans: Span[];
	private readonly onTerm: TermClick | undefined;
	private width = 80;
	private view: View;
	constructor(plain: string, spans: Span[], onTerm: TermClick | undefined) {
		this.plain = plain;
		this.spans = spans;
		this.onTerm = onTerm;
		this.view = viewOf(plain, spans, []);
	}
	render(width: number): readonly string[] {
		this.width = width;
		this.view = viewOf(this.plain, this.spans, swapsOf(this.plain));
		return new Text(paintedView(this.view), 0, 0).render(width);
	}
	handleMouse(e: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (!this.onTerm || e.type !== "click" || e.button !== "left") return undefined;
		const at = offsetAt(this.view.text, this.width, e.x, e.y);
		if (at === undefined) return undefined;
		const mark = this.view.marks.find((m) => at >= m.start && at < m.end);
		if (mark) {
			if (mark.swap.state === "busy") return { handled: true };
			clearSwap(this.plain, mark.swap.start);
			return { handled: true, render: true };
		}
		const sp = this.view.spans.find((x) => at >= x.start && at < x.end);
		if (!sp) return undefined;
		this.onTerm(this.view.text.slice(sp.start, sp.end), sp.os, this.plain);
		return { handled: true, render: true };
	}
	invalidate() {}
}

// ---------- cards ----------

const header = (t: any, title: string, src?: Source) =>
	new Text(t.fg("dim", `── ${title}${src ? ` · ${src.label ?? `${src.agent} · ${path.basename(src.cwd)}`}` : ""} ──`), 0, 0);


const blockCache = new Map<string, string[]>();
function blocksFor(file: string, boxes: Placed[] | undefined): string[] {
	const key = `${file}|${JSON.stringify(boxes ?? [])}`;
	let lines = blockCache.get(key);
	if (!lines) {
		try {
			lines = halfBlocks(fs.readFileSync(file), 72, boxes ?? []);
		} catch {
			lines = [];
		}
		blockCache.set(key, lines);
	}
	return lines;
}

/** Pi detects Kitty/iTerm2 support (Herdr, Kitty, Ghostty, WezTerm, iTerm2); without it the picture is drawn as text. TAKI_IMAGES=0 forces the text drawing. */
export function canShowImages(): boolean {
	if (process.env.TAKI_IMAGES === "0") return false;
	return !!getCapabilities().images;
}

/** A legend (one colored number per box, same colors as the tags or highlight groups) and then the picture. */
function addShots(box: Box, t: any, shots: Shot[] | undefined) {
	for (const shot of shots ?? []) {
		for (const l of shot.legend) box.addChild(new Text(`   ▣ ${paint(l.color, ` ${NUM[l.color] ?? l.color + 1} `)} ${t.fg("muted", l.note)}`, 0, 0));
		let b64: string | undefined;
		try {
			if (canShowImages()) b64 = fs.readFileSync(shot.path).toString("base64");
		} catch {}
		if (b64) {
			box.addChild(new Image(b64, "image/png", { fallbackColor: (s: string) => t.fg("dim", s) }, { maxWidthCells: 60, maxHeightCells: 16 }));
		} else {
			// no real images here: a zoomed crop around the boxes, drawn with half-block characters, outlined in the boxes' colors
			for (const line of blocksFor(shot.crop ?? shot.path, shot.cropBoxes)) box.addChild(new Text(`     ${line}`, 0, 0));
			box.addChild(new Text(t.fg("dim", `     ${shot.path}`), 0, 0));
		}
	}
}

export function tagCard(data: CardData | undefined, theme: unknown): Box {
	const t = theme as any;
	const box = new Box(1, 0);
	const src = data?.source;
	box.addChild(header(t, "taki", src));
	if (src) box.addChild(new Text(t.fg("dim", `   “${src.snippet}”`), 0, 0));
	for (const tag of data?.tags ?? []) {
		const k = KINDS[tag.kind] ?? KINDS.info;
		const pill = t.bg(k.bg, t.fg(k.fg, t.bold(` ${k.icon} ${(tag.label || tag.kind).toUpperCase()} `)));
		const num = tag.color !== undefined ? `${paint(tag.color, ` ${NUM[tag.color] ?? tag.color + 1} `)} ` : "";
		box.addChild(new Text(`${num}${pill} ${t.fg("dim", tag.preview)}`, 0, 0));
		if (tag.why) box.addChild(new Text(t.fg("muted", `   ↳ ${tag.why}`), 0, 0));
		for (const e of tag.evidence ?? []) box.addChild(new Text(t.fg("dim", `   → ${e}`), 0, 0));
		if (tag.missing) box.addChild(new Text(t.fg("warning", `   ⚠ no step shows: ${tag.missing}`), 0, 0));
	}
	addShots(box, t, data?.shots);
	return box;
}

export function highlightCard(d: HighlightCardData | undefined, theme: unknown, onTerm?: TermClick): Box {
	const t = theme as any;
	const box = new Box(1, 0);
	box.addChild(header(t, "taki · highlight", d?.source));
	box.addChild(new Text(`${t.fg("accent", "›")} ${t.fg("muted", d?.instruction ?? "")}`, 0, 0));
	for (const [i, g] of (d?.groups ?? []).entries()) {
		const c = g.color ?? i;
		box.addChild(new Text(`${paint(c, ` ${NUM[c] ?? c + 1} ${g.label} `)} ${t.fg("muted", g.meaning)}`, 0, 0));
	}
	box.addChild(new Text("", 0, 0));
	box.addChild(new ClickableText(d?.plain ?? "", d?.spans ?? [], onTerm));
	if (onTerm) box.addChild(new Text(t.fg("dim", "click a colored phrase to rewrite its sentence without it, right here · click the sentence to undo · or /tax plain"), 0, 0));
	addShots(box, t, d?.shots);
	return box;
}

export function textCard(d: TextCardData | undefined, theme: unknown, markdownTheme: any): Box {
	const t = theme as any;
	const box = new Box(1, 0);
	box.addChild(header(t, "taki", d?.source));
	box.addChild(new Text(`${t.fg("accent", "›")} ${t.fg("muted", d?.action ?? "")}`, 0, 0));
	box.addChild(new Text("", 0, 0));
	box.addChild(new Markdown(d?.text ?? "", 0, 0, markdownTheme));
	return box;
}

// ---------- code: lines painted by purpose; click a line to have it explained under it ----------

export interface CodeCardData {
	instruction: string;
	code: CodeResult;
	source?: Source;
}

const lineNotes = new Map<string, Map<number, string>>();
const codeKey = (c: CodeResult) => `${c.file}:${c.start}:${c.lines.join("\n")}`;
export const noteOf = (c: CodeResult, line: number) => lineNotes.get(codeKey(c))?.get(line);
export function setNote(c: CodeResult, line: number, text: string | undefined) {
	const notes = lineNotes.get(codeKey(c)) ?? new Map<number, string>();
	if (text === undefined) notes.delete(line);
	else notes.set(line, text);
	lineNotes.set(codeKey(c), notes);
}

export type LineClick = (code: CodeResult, line: number, instruction: string) => void;

class ClickableCode implements Component {
	private readonly data: CodeCardData;
	private readonly onLine: LineClick | undefined;
	/** Which file line each rendered row belongs to. */
	private rows: number[] = [];
	constructor(data: CodeCardData, onLine: LineClick | undefined) {
		this.data = data;
		this.onLine = onLine;
	}
	render(width: number): readonly string[] {
		const { code } = this.data;
		const out: string[] = [];
		this.rows = [];
		const digits = String(code.start + code.lines.length - 1).length;
		code.lines.forEach((raw, i) => {
			const n = code.start + i;
			const g = code.groups.findIndex((x) => x.lines.includes(n));
			const text = raw.replace(/\t/g, "  ");
			const indent = text.length - text.trimStart().length;
			const body = g < 0 ? text : text.slice(0, indent) + paint(g, text.slice(indent));
			const mark = g < 0 ? " " : paint(g, NUM[g]!);
			// long lines wrap under their own gutter instead of being cut
			wrapTextWithAnsi(body, Math.max(10, width - digits - 5)).forEach((part, k) => {
				out.push(`${k ? " " : mark} \x1b[38;5;244m${k ? " ".repeat(digits) : String(n).padStart(digits)} │\x1b[39m ${part}\x1b[0m`);
				this.rows.push(n);
			});
			const note = noteOf(code, n);
			if (note)
				for (const l of wrapTextWithAnsi(note, Math.max(10, width - digits - 8))) {
					out.push(`${" ".repeat(digits + 5)}\x1b[38;5;114m↳ ${l}\x1b[39m`);
					this.rows.push(n);
				}
		});
		return out;
	}
	handleMouse(e: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (!this.onLine || e.type !== "click" || e.button !== "left") return undefined;
		const n = this.rows[e.y];
		if (n === undefined) return undefined;
		this.onLine(this.data.code, n, this.data.instruction);
		return { handled: true, render: true };
	}
	invalidate() {}
}

export function codeCard(d: CodeCardData | undefined, theme: unknown, onLine?: LineClick): Box {
	const t = theme as any;
	const box = new Box(1, 0);
	box.addChild(header(t, "taki · code", d?.source));
	if (!d) return box;
	box.addChild(new Text(`${t.fg("accent", "›")} ${t.fg("muted", d.instruction)}`, 0, 0));
	d.code.groups.forEach((g, i) => box.addChild(new Text(`${paint(i, ` ${NUM[i]} ${g.label} `)} ${t.fg("muted", g.meaning)}`, 0, 0)));
	box.addChild(new Text("", 0, 0));
	box.addChild(new Text(t.fg("dim", `${d.code.file} · lines ${d.code.start}–${d.code.start + d.code.lines.length - 1}`), 0, 0));
	box.addChild(new ClickableCode(d, onLine));
	box.addChild(new Text(t.fg("dim", `${onLine ? "click a line to have it explained · " : ""}files sent to the model: ${d.code.sent.join(", ")}`), 0, 0));
	return box;
}
