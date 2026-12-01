/** Card rendering for the Pi adapter. Pure functions of (data, theme), so they can also be rendered outside Pi (README images). */
import * as fs from "node:fs";
import * as path from "node:path";
import { Box, type Component, getCapabilities, Image, Markdown, Text, type TuiMouseEvent, type TuiMouseEventResult, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { type HlGroup, sentenceAround, type Span } from "../../core/actions.ts";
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

export function paintedText(plain: string, spans: Span[]): string {
	let out = "";
	let pos = 0;
	for (const sp of spans) {
		out += plain.slice(pos, sp.start) + paint(sp.group, plain.slice(sp.start, sp.end));
		pos = sp.end;
	}
	return out + plain.slice(pos);
}


/** Which highlighted span is under the pointer, given the card's text wrapped to `width` columns; x, y are local to the text. */
export function spanAt(plain: string, spans: Span[], width: number, x: number, y: number): Span | undefined {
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
			if (x < col) return spans.find((sp) => start + k >= sp.start && start + k < sp.end);
		}
		return undefined;
	}
	return undefined;
}

export type TermClick = (term: string, sentence: string, plain: string) => void;

/** The highlighted passage; a left click on a colored phrase reports the phrase and its sentence. */
class ClickableText implements Component {
	private readonly text: Text;
	private readonly plain: string;
	private readonly spans: Span[];
	private readonly onTerm: TermClick | undefined;
	private width = 80;
	constructor(plain: string, spans: Span[], onTerm: TermClick | undefined) {
		this.plain = plain;
		this.spans = spans;
		this.onTerm = onTerm;
		this.text = new Text(paintedText(plain, spans), 0, 0);
	}
	render(width: number): readonly string[] {
		this.width = width;
		return this.text.render(width);
	}
	handleMouse(e: TuiMouseEvent): TuiMouseEventResult | undefined {
		if (!this.onTerm || e.type !== "click" || e.button !== "left") return undefined;
		const sp = spanAt(this.plain, this.spans, this.width, e.x, e.y);
		if (!sp) return undefined;
		this.onTerm(this.plain.slice(sp.start, sp.end), sentenceAround(this.plain, sp.start), this.plain);
		return { handled: true, render: true };
	}
	invalidate() {
		this.text.invalidate();
	}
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
	if (onTerm) box.addChild(new Text(t.fg("dim", "click a colored phrase to see its sentence without it · or /tag plain"), 0, 0));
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
