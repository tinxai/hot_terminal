/** ANSI -> SVG with a stand-in Pi theme, plus the red callouts used by make-demo.ts. */
import * as fs from "node:fs";

// A stand-in for Pi's theme: same token names, 256-color values close to a dark theme.
const FG: Record<string, number> = { accent: 75, warning: 214, success: 114, error: 203, muted: 250, dim: 244 };
const BG: Record<string, number> = { toolPendingBg: 238, toolSuccessBg: 22, toolErrorBg: 52, selectedBg: 24 };
export const theme = {
	fg: (c: string, s: string) => `\x1b[38;5;${FG[c] ?? 250}m${s}\x1b[39m`,
	bg: (c: string, s: string) => `\x1b[48;5;${BG[c] ?? 238}m${s}\x1b[49m`,
	bold: (s: string) => `\x1b[1m${s}\x1b[22m`,
};

// ---------- ANSI -> SVG ----------

export function xterm(n: number): string {
	const std = ["#000000", "#cd3131", "#0dbc79", "#e5e510", "#2472c8", "#bc3fbc", "#11a8cd", "#e5e5e5", "#666666", "#f14c4c", "#23d18b", "#f5f543", "#3b8eea", "#d670d6", "#29b8db", "#ffffff"];
	if (n < 16) return std[n]!;
	if (n < 232) {
		const lv = [0, 95, 135, 175, 215, 255];
		const i = n - 16;
		const h = (v: number) => v.toString(16).padStart(2, "0");
		return `#${h(lv[Math.floor(i / 36)]!)}${h(lv[Math.floor(i / 6) % 6]!)}${h(lv[i % 6]!)}`;
	}
	const g = 8 + 10 * (n - 232);
	return `#${g.toString(16).padStart(2, "0").repeat(3)}`;
}

export interface Run {
	text: string;
	fg?: string;
	bg?: string;
	bold: boolean;
}

export function parseAnsi(line: string): Run[] {
	const runs: Run[] = [];
	let fg: string | undefined;
	let bg: string | undefined;
	let bold = false;
	let pos = 0;
	const push = (text: string) => text && runs.push({ text, fg, bg, bold });
	for (const m of line.matchAll(/\x1b\[([0-9;]*)m/g)) {
		push(line.slice(pos, m.index));
		pos = m.index! + m[0].length;
		const codes = m[1]!.split(";").map(Number);
		for (let i = 0; i < codes.length; i++) {
			const c = codes[i]!;
			if (c === 0) [fg, bg, bold] = [undefined, undefined, false];
			else if (c === 1) bold = true;
			else if (c === 22) bold = false;
			else if (c === 39) fg = undefined;
			else if (c === 49) bg = undefined;
			else if (c === 38 && codes[i + 1] === 5) (fg = xterm(codes[i + 2]!)), (i += 2);
			else if (c === 48 && codes[i + 1] === 5) (bg = xterm(codes[i + 2]!)), (i += 2);
		}
	}
	push(line.slice(pos));
	return runs;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const CW = 9.6;
export const LH = 24;
export const FONT = "Menlo, 'JetBrains Mono', Consolas, 'DejaVu Sans Mono', monospace";

export interface Overlay {
	file: string;
	row: number; // first text row it covers
	col: number;
	widthCols: number;
}

/** A callout: a red box around the text `find` (down to the line containing `to`), an arrow, and a label. The rest is dimmed. */
export interface Mark {
	find?: string;
	to?: string;
	/** Instead of searching text: a region in character cells. */
	area?: { row: number; col: number; rows: number; cols: number };
	label?: string;
}

const RED = "#ff4d4f";
const SANS = "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const plainLine = (l: string) => l.replace(/\x1b\[[0-9;]*m/g, "");

function boxOf(lines: string[], m: Mark): { row: number; col: number; rows: number; cols: number } {
	if (m.area) return m.area;
	const text = lines.map(plainLine);
	const first = text.findIndex((l) => l.includes(m.find!));
	if (first < 0) throw new Error(`mark: "${m.find}" is not on screen`);
	const col = Array.from(text[first]!.slice(0, text[first]!.indexOf(m.find!))).length;
	if (!m.to) return { row: first, col, rows: 1, cols: Array.from(m.find!).length };
	const last = text.findIndex((l, i) => i >= first && l.includes(m.to!));
	if (last < 0) throw new Error(`mark: "${m.to}" is not below "${m.find}"`);
	const part = text.slice(first, last + 1);
	const left = Math.min(...part.map((l) => (l.trim() ? l.length - l.trimStart().length : 999)));
	const right = Math.max(...part.map((l) => Array.from(l.trimEnd()).length));
	return { row: first, col: last === first ? col : left, rows: last - first + 1, cols: right - (last === first ? col : left) };
}

function callouts(lines: string[], marks: Mark[], w: number, h: number, padX: number, top: number): string {
	if (!marks.length) return "";
	const rects = marks.map((m) => {
		const b = boxOf(lines, m);
		return { x: padX + b.col * CW - 7, y: top + b.row * LH - 20, w: b.cols * CW + 14, h: b.rows * LH + 8, label: m.label };
	});
	let out = `<mask id="spot"><rect width="${w}" height="${h}" fill="white"/>${rects.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="8" fill="black"/>`).join("")}</mask>`;
	out += `<rect y="${top + 8}" width="${w}" height="${h - top - 8}" fill="#000" opacity="0.5" mask="url(#spot)"/>`;
	for (const r of rects) {
		out += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="8" fill="none" stroke="${RED}" stroke-width="3"/>`;
		if (!r.label) continue;
		const lw = r.label.length * 8.6 + 28;
		const lh = 34;
		let lx: number;
		let ly: number;
		let from: [number, number];
		let tip: [number, number];
		if (r.x + r.w + 56 + lw < w) {
			[lx, ly] = [r.x + r.w + 52, r.y + r.h / 2 - lh / 2];
			[from, tip] = [[lx, ly + lh / 2], [r.x + r.w + 4, r.y + r.h / 2]];
		} else {
			const above = r.y - 70 > top;
			lx = Math.max(12, Math.min(w - lw - 12, r.x + r.w / 2 - lw / 2 + 60));
			ly = above ? r.y - 62 : r.y + r.h + 30;
			const tx = Math.max(r.x + 20, Math.min(r.x + r.w - 20, lx + lw / 2 - 60));
			[from, tip] = above ? [[lx + lw / 2 - 20, ly + lh], [tx, r.y - 4]] : [[lx + lw / 2 - 20, ly], [tx, r.y + r.h + 4]];
		}
		const a = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
		const head = [0.45, -0.45].map((d) => `${(tip[0] - 13 * Math.cos(a + d)).toFixed(1)},${(tip[1] - 13 * Math.sin(a + d)).toFixed(1)}`).join(" ");
		out += `<line x1="${from[0]}" y1="${from[1]}" x2="${(tip[0] - 8 * Math.cos(a)).toFixed(1)}" y2="${(tip[1] - 8 * Math.sin(a)).toFixed(1)}" stroke="${RED}" stroke-width="3.5"/><polygon points="${tip[0]},${tip[1]} ${head}" fill="${RED}"/>`;
		out += `<rect x="${lx}" y="${ly}" width="${lw}" height="${lh}" rx="17" fill="${RED}"/><text x="${lx + lw / 2}" y="${ly + 22}" fill="#fff" font-family="${SANS}" font-size="15.5" font-weight="700" text-anchor="middle">${esc(r.label)}</text>`;
	}
	return out;
}

/** Big keys in the middle of the screen, for a shortcut. */
function keycaps(keys: string[], w: number, h: number): string {
	const widths = keys.map((k) => k.length * 20 + 56);
	let x = w / 2 - (widths.reduce((a, b) => a + b, 0) + (keys.length - 1) * 44) / 2;
	const y = h / 2 - 120;
	return keys
		.map((k, i) => {
			const kw = widths[i]!;
			const out = `<rect x="${x}" y="${y + 6}" width="${kw}" height="68" rx="12" fill="#0d0e11"/><rect x="${x}" y="${y}" width="${kw}" height="68" rx="12" fill="#eceef2"/><text x="${x + kw / 2}" y="${y + 44}" fill="#1b1d23" font-family="${SANS}" font-size="28" font-weight="700" text-anchor="middle">${esc(k)}</text>${i < keys.length - 1 ? `<text x="${x + kw + 22}" y="${y + 44}" fill="#fff" font-family="${SANS}" font-size="28" text-anchor="middle">+</text>` : ""}`;
			x += kw + 44;
			return out;
		})
		.join("");
}

export function svgFromLines(lines: string[], opts: { cols: number; title: string; images?: Overlay[]; marks?: Mark[]; keys?: string[] }): string {
	const padX = 22;
	const top = 54;
	const w = Math.round(opts.cols * CW + padX * 2);
	const h = top + lines.length * LH + 22;
	let body = "";
	lines.forEach((line, row) => {
		let col = 0;
		const y = top + row * LH;
		for (const r of parseAnsi(line)) {
			const chars = Array.from(r.text);
			const x = padX + col * CW;
			const width = chars.length * CW;
			if (r.bg) body += `<rect x="${x.toFixed(1)}" y="${y - 17}" width="${width.toFixed(1)}" height="${LH}" fill="${r.bg}"/>`;
			if (r.text.trim()) {
				body += `<text x="${x.toFixed(1)}" y="${y}" fill="${r.fg ?? "#d4d4d4"}" textLength="${width.toFixed(1)}" lengthAdjust="spacingAndGlyphs" font-weight="${r.bold ? 700 : 400}" xml:space="preserve">${esc(r.text)}</text>`;
			}
			col += chars.length;
		}
	});
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}" font-size="15.5">
<rect width="${w}" height="${h}" rx="12" fill="#1b1d23"/>
<rect width="${w}" height="34" rx="12" fill="#2a2d36"/><rect y="20" width="${w}" height="14" fill="#2a2d36"/>
<circle cx="20" cy="17" r="6" fill="#ff5f56"/><circle cx="40" cy="17" r="6" fill="#ffbd2e"/><circle cx="60" cy="17" r="6" fill="#27c93f"/>
<text x="${w / 2}" y="22" fill="#8b909c" text-anchor="middle" font-size="13">${esc(opts.title)}</text>
${body}${(opts.images ?? []).map((o) => {
		const buf = fs.readFileSync(o.file);
		const wPx = o.widthCols * CW;
		const hPx = (wPx * 576) / 900; // the sample screenshot is 900x576
		return `<image x="${(padX + o.col * CW).toFixed(1)}" y="${top + o.row * LH - 17}" width="${wPx.toFixed(1)}" height="${hPx.toFixed(1)}" href="data:image/png;base64,${buf.toString("base64")}"/>`;
	}).join("")}${callouts(lines, opts.marks ?? [], w, h, padX, top)}${opts.keys ? keycaps(opts.keys, w, h) : ""}
</svg>
`;
}

export function render(component: { render(width: number): readonly string[] }, cols: number): string[] {
	return component.render(cols).map((l) => l.replace(/\s+$/, ""));
}

