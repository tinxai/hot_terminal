/** Card rendering for the Pi adapter. Pure functions of (data, theme), so they can also be rendered outside Pi (README images). */
import * as fs from "node:fs";
import * as path from "node:path";
import { Box, getCapabilities, Image, Markdown, Text } from "@earendil-works/pi-tui";
import type { HlGroup, Span } from "../../core/actions.ts";
import { halfBlocks } from "../../core/annotate.ts";
import type { Kind, Source, Tag } from "../../core/types.ts";

export interface CardData {
	tags: Tag[];
	source?: Source;
}
export interface HighlightCardData {
	instruction: string;
	plain: string;
	groups: HlGroup[];
	spans: Span[];
	source?: Source;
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


// ---------- cards ----------

const header = (t: any, title: string, src?: Source) =>
	new Text(t.fg("dim", `── ${title}${src ? ` · ${src.label ?? `${src.agent} · ${path.basename(src.cwd)}`}` : ""} ──`), 0, 0);

/** Pi detects Kitty/iTerm2 support, but a multiplexer in between may swallow the picture (Herdr does, tested). TAKI_IMAGES=1|0 overrides. */
export function canShowImages(): boolean {
	if (process.env.TAKI_IMAGES === "0") return false;
	if (process.env.TAKI_IMAGES === "1") return !!getCapabilities().images;
	return !!getCapabilities().images && !process.env.HERDR_PANE_ID;
}

const blockCache = new Map<string, string[]>();
function blocksFor(file: string, box?: [number, number, number, number]): string[] {
	let lines = blockCache.get(file);
	if (!lines) {
		try {
			lines = halfBlocks(fs.readFileSync(file), 72, box);
		} catch {
			lines = [];
		}
		blockCache.set(file, lines);
	}
	return lines;
}

/** The picture with the model's box on it, if the terminal can show images; otherwise a line with the file path. */
function addShot(box: Box, t: any, file: string, note: string, crop?: string, cropBox?: [number, number, number, number]) {
	const label = `   ▣ ${note || "image"} ${t.fg("dim", "(model's box)")}`;
	let b64: string | undefined;
	try {
		if (canShowImages()) b64 = fs.readFileSync(file).toString("base64");
	} catch {}
	if (!b64) {
		// no real images here: draw the picture with half-block characters, and keep the path for the full-size file
		box.addChild(new Text(t.fg("muted", label), 0, 0));
		for (const line of blocksFor(crop ?? file, cropBox)) box.addChild(new Text(`     ${line}`, 0, 0));
		return box.addChild(new Text(t.fg("dim", `     ${file}`), 0, 0));
	}
	box.addChild(new Text(t.fg("muted", label), 0, 0));
	box.addChild(new Image(b64, "image/png", { fallbackColor: (s: string) => t.fg("dim", s) }, { maxWidthCells: 60, maxHeightCells: 16 }));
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
		box.addChild(new Text(`${pill} ${t.fg("dim", tag.preview)}`, 0, 0));
		if (tag.why) box.addChild(new Text(t.fg("muted", `   ↳ ${tag.why}`), 0, 0));
		for (const e of tag.evidence ?? []) box.addChild(new Text(t.fg("dim", `   → ${e}`), 0, 0));
		if (tag.missing) box.addChild(new Text(t.fg("warning", `   ⚠ no step shows: ${tag.missing}`), 0, 0));
		for (const shot of tag.shots ?? []) addShot(box, t, shot.path, shot.note, shot.crop, shot.cropBox);
	}
	return box;
}

export function highlightCard(d: HighlightCardData | undefined, theme: unknown): Box {
	const t = theme as any;
	const box = new Box(1, 0);
	box.addChild(header(t, "taki · highlight", d?.source));
	box.addChild(new Text(`${t.fg("accent", "›")} ${t.fg("muted", d?.instruction ?? "")}`, 0, 0));
	for (const [i, g] of (d?.groups ?? []).entries()) {
		const c = g.color ?? i;
		box.addChild(new Text(`${paint(c, ` ${NUM[c] ?? c + 1} ${g.label} `)} ${t.fg("muted", g.meaning)}`, 0, 0));
	}
	box.addChild(new Text("", 0, 0));
	box.addChild(new Text(paintedText(d?.plain ?? "", d?.spans ?? []), 0, 0));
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
