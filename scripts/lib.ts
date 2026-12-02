/** Shared by make-assets.ts and make-demo.ts: ANSI -> SVG with a stand-in Pi theme. */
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

export function svgFromLines(lines: string[], opts: { cols: number; title: string; images?: Overlay[] }): string {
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
	}).join("")}
</svg>
`;
}

export function render(component: { render(width: number): readonly string[] }, cols: number): string[] {
	return component.render(cols).map((l) => l.replace(/\s+$/, ""));
}

