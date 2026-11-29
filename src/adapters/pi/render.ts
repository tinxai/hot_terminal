/** Card rendering for the Pi adapter. Pure functions of (data, theme), so they can also be rendered outside Pi (README images). */
import * as path from "node:path";
import { Box, Markdown, Text } from "@earendil-works/pi-tui";
import type { HlGroup, Span } from "../../core/actions.ts";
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
