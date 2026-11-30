/**
 * Draw a model-proposed box on a screenshot: dim everything outside it, outline it in red, save a PNG.
 * Pure JS (pngjs + jpeg-js), so it works wherever Node does. The box is the model's guess; code only keeps it inside the picture.
 */
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import jpeg from "jpeg-js";
import { PNG } from "pngjs";
import type { HlGroup } from "./actions.ts";
import type { ImageData, Shot, Step, Tag } from "./types.ts";

export const IMG_DIR = path.join(os.homedir(), ".taki", "img");
const MAX_W = 900;

interface Raster {
	width: number;
	height: number;
	data: Uint8Array; // RGBA
}

function decode(img: ImageData): Raster | undefined {
	try {
		const buf = Buffer.from(img.data, "base64");
		if (/png/.test(img.mime)) {
			const p = PNG.sync.read(buf);
			return { width: p.width, height: p.height, data: p.data };
		}
		const j = jpeg.decode(buf, { useTArray: true });
		return { width: j.width, height: j.height, data: j.data };
	} catch {
		return undefined;
	}
}

/** Area-average resample to w x h (used for shrinking only). */
function resample(r: Raster, w: number, h: number): Raster {
	const sx = r.width / w;
	const sy = r.height / h;
	const out = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) {
		const y0 = Math.floor(y * sy);
		const y1 = Math.min(r.height, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
		for (let x = 0; x < w; x++) {
			const x0 = Math.floor(x * sx);
			const x1 = Math.min(r.width, Math.max(x0 + 1, Math.floor((x + 1) * sx)));
			let a = 0, g = 0, b = 0, n = 0;
			for (let yy = y0; yy < y1; yy++)
				for (let xx = x0; xx < x1; xx++) {
					const i = (yy * r.width + xx) * 4;
					a += r.data[i]!; g += r.data[i + 1]!; b += r.data[i + 2]!; n++;
				}
			const o = (y * w + x) * 4;
			out[o] = a / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
		}
	}
	return { width: w, height: h, data: out };
}

/** Area-average downscale to at most MAX_W wide. */
function shrink(r: Raster): Raster {
	if (r.width <= MAX_W) return r;
	return resample(r, MAX_W, Math.max(1, Math.round((r.height * MAX_W) / r.width)));
}

/**
 * The picture as the model gets it: at most 900 px wide, always PNG, with its size recorded.
 * The model answers in pixels of exactly this picture, which are then turned into fractions.
 */
export function prepare(img: ImageData): ImageData | undefined {
	const raw = decode(img);
	if (!raw) return undefined;
	const r = shrink(raw);
	const png = new PNG({ width: r.width, height: r.height });
	for (let i = 0; i < r.data.length; i++) png.data[i] = r.data[i]!;
	for (let i = 3; i < png.data.length; i += 4) png.data[i] = 255;
	return { data: PNG.sync.write(png).toString("base64"), mime: "image/png", width: r.width, height: r.height };
}

// Same hues as the text highlight palette (render.ts PALETTE), so a box and the text it belongs to share a color.
export const BOX_RGB: [number, number, number][] = [
	[0, 95, 175], // blue
	[175, 95, 0], // orange
	[0, 135, 0], // green
	[135, 0, 175], // purple
	[175, 0, 0], // red
	[0, 135, 135], // teal
];

export type Rect = [number, number, number, number]; // 0-1000, x1 y1 x2 y2
export interface Placed {
	rect: Rect;
	color: number;
}
/** One region on one step's picture, in the color of the tag or highlight group it belongs to. */
export interface Item {
	step: number; // 1-based
	rect: Rect;
	color: number;
	note: string;
}

// 3x5 digits for the number chip on each box
const DIGITS = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111"];

function fillRect(png: PNG, x0: number, y0: number, x1: number, y1: number, c: [number, number, number]) {
	for (let y = Math.max(0, y0); y < Math.min(png.height, y1); y++)
		for (let x = Math.max(0, x0); x < Math.min(png.width, x1); x++) {
			const i = (y * png.width + x) * 4;
			[png.data[i], png.data[i + 1], png.data[i + 2]] = c;
		}
}

function chip(png: PNG, x: number, y: number, digit: number, c: [number, number, number]) {
	const s = 3;
	fillRect(png, x, y, x + 3 * s + 6, y + 5 * s + 6, [255, 255, 255]);
	fillRect(png, x + 1, y + 1, x + 3 * s + 5, y + 5 * s + 5, c);
	const bits = DIGITS[digit % 10]!;
	for (let i = 0; i < 15; i++) if (bits[i] === "1") fillRect(png, x + 3 + (i % 3) * s, y + 3 + Math.floor(i / 3) * s, x + 3 + (i % 3) * s + s, y + 3 + Math.floor(i / 3) * s + s, [255, 255, 255]);
}

/** Dim everything outside the boxes, outline each box in its color with a white edge, and put its number on the corner. */
function drawItems(img: ImageData, placed: Placed[]): PNG | undefined {
	const raw = decode(img);
	if (!raw) return undefined;
	const r = shrink(raw);
	const px = placed.map((p) => ({
		x1: Math.round((p.rect[0] / 1000) * (r.width - 1)),
		y1: Math.round((p.rect[1] / 1000) * (r.height - 1)),
		x2: Math.round((p.rect[2] / 1000) * (r.width - 1)),
		y2: Math.round((p.rect[3] / 1000) * (r.height - 1)),
		c: BOX_RGB[p.color % BOX_RGB.length]!,
		n: (p.color % BOX_RGB.length) + 1,
	}));
	const png = new PNG({ width: r.width, height: r.height });
	for (let y = 0; y < r.height; y++)
		for (let x = 0; x < r.width; x++) {
			const i = (y * r.width + x) * 4;
			const inside = px.some((b) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2);
			const k = inside ? 1 : 0.4;
			png.data[i] = r.data[i]! * k;
			png.data[i + 1] = r.data[i + 1]! * k;
			png.data[i + 2] = r.data[i + 2]! * k;
			png.data[i + 3] = 255;
		}
	const t = 3;
	for (const b of px) {
		fillRect(png, b.x1 - 1, b.y1 - 1, b.x2 + 2, b.y2 + 2, [255, 255, 255]); // white edge, then the colored line inside it
		for (let y = b.y1; y <= b.y2; y++)
			for (let x = b.x1; x <= b.x2; x++) {
				const edge = x < b.x1 + t || x > b.x2 - t || y < b.y1 + t || y > b.y2 - t;
				const i = (y * png.width + x) * 4;
				if (edge) [png.data[i], png.data[i + 1], png.data[i + 2]] = b.c;
				else {
					// restore the picture inside the white edge (the edge fill covered it)
					const o = (y * r.width + x) * 4;
					[png.data[i], png.data[i + 1], png.data[i + 2]] = [r.data[o]!, r.data[o + 1]!, r.data[o + 2]!];
				}
			}
		chip(png, b.x1, b.y1 >= 24 ? b.y1 - 24 : b.y1 + t + 1, b.n, b.c);
	}
	return png;
}

/** Draw several boxes on one picture; returns PNG bytes. */
export function drawBoxes(img: ImageData, placed: Placed[]): Buffer | undefined {
	const png = drawItems(img, placed);
	return png && PNG.sync.write(png);
}

/**
 * The boxes and some surroundings (the union of the boxes, plus its own size again on every side, at least 12% of the picture), cut from the clean picture.
 * `boxes` are the same rects in 0-1000 of the crop, so a text renderer can outline them at its own resolution.
 */
export function cleanCrop(img: ImageData, placed: Placed[]): { png: Buffer; boxes: Placed[] } | undefined {
	const raw = decode(img);
	if (!raw || !placed.length) return undefined;
	const r = shrink(raw);
	const ux0 = Math.min(...placed.map((p) => p.rect[0])), uy0 = Math.min(...placed.map((p) => p.rect[1]));
	const ux1 = Math.max(...placed.map((p) => p.rect[2])), uy1 = Math.max(...placed.map((p) => p.rect[3]));
	const bx0 = (ux0 / 1000) * r.width, by0 = (uy0 / 1000) * r.height, bx1 = (ux1 / 1000) * r.width, by1 = (uy1 / 1000) * r.height;
	const mx = Math.max((bx1 - bx0) * 0.5, r.width * 0.12);
	const my = Math.max((by1 - by0) * 0.5, r.height * 0.12);
	const x0 = Math.max(0, Math.floor(bx0 - mx)), y0 = Math.max(0, Math.floor(by0 - my));
	const x1 = Math.min(r.width, Math.ceil(bx1 + mx)), y1 = Math.min(r.height, Math.ceil(by1 + my));
	const w = x1 - x0, h = y1 - y0;
	const out = new PNG({ width: w, height: h });
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const si = ((y0 + y) * r.width + (x0 + x)) * 4, di = (y * w + x) * 4;
			out.data[di] = r.data[si]!; out.data[di + 1] = r.data[si + 1]!; out.data[di + 2] = r.data[si + 2]!; out.data[di + 3] = 255;
		}
	const rel = (v: number, o: number, size: number) => Math.round(((v - o) / size) * 1000);
	const boxes = placed.map((p) => ({
		color: p.color,
		rect: [rel((p.rect[0] / 1000) * r.width, x0, w), rel((p.rect[1] / 1000) * r.height, y0, h), rel((p.rect[2] / 1000) * r.width, x0, w), rel((p.rect[3] / 1000) * r.height, y0, h)] as Rect,
	}));
	return { png: PNG.sync.write(out), boxes };
}

/** The boxes of tags, each in its tag's color. */
export function itemsFromTags(tags: Tag[]): Item[] {
	return tags.flatMap((t) => (t.boxes ?? []).map((b) => ({ step: b.step, rect: b.rect, color: t.color ?? 0, note: b.note || t.label })));
}

/** The boxes of highlight groups, each in its group's color (the color its phrases have in the text). */
export function itemsFromGroups(groups: HlGroup[]): Item[] {
	return groups.flatMap((g, i) => (g.boxes ?? []).map((b) => ({ step: b.step, rect: b.rect, color: g.color ?? i, note: b.note || g.label })));
}

/**
 * One annotated picture per step that has boxes, all of that picture's boxes on it, each in its own color.
 * The file name depends on the content, so the same picture with the same boxes is not written twice.
 */
export function annotateShots(items: Item[], steps: Step[], dir = IMG_DIR): Shot[] {
	const shots: Shot[] = [];
	const byStep = new Map<number, Item[]>();
	for (const it of items) if (steps[it.step - 1]?.image) byStep.set(it.step, [...(byStep.get(it.step) ?? []), it]);
	for (const [step, list] of byStep) {
		const img = steps[step - 1]!.image!;
		const placed = list.map((i) => ({ rect: i.rect, color: i.color }));
		const full = drawBoxes(img, placed);
		const cc = cleanCrop(img, placed);
		if (!full || !cc) continue;
		try {
			fs.mkdirSync(dir, { recursive: true });
			const name = crypto.createHash("sha1").update(img.data.slice(0, 4000)).update(JSON.stringify(placed)).digest("hex").slice(0, 12);
			const file = path.join(dir, `${name}.png`);
			const crop = path.join(dir, `${name}.crop.png`);
			fs.writeFileSync(file, full);
			fs.writeFileSync(crop, cc.png);
			shots.push({ path: file, crop, cropBoxes: cc.boxes, legend: list.map((i) => ({ color: i.color, note: i.note })) });
		} catch {}
	}
	return shots;
}

const LEVELS = [0, 95, 135, 175, 215, 255];
const nearest = (v: number) => LEVELS.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(LEVELS[best]! - v) ? i : best), 0);
const xterm256 = (r: number, g: number, b: number) => 16 + 36 * nearest(r) + 6 * nearest(g) + nearest(b);

/**
 * A picture as text, two pixels per character cell (upper half block, foreground = top pixel, background = bottom pixel),
 * in 256 colors. Works in any terminal, including ones that swallow real images (Herdr). Coarse, but a box stays easy to see.
 */
export function halfBlocks(png: Buffer, cols = 64, boxes: Placed[] = [], maxRows = 18): string[] {
	let src: Raster;
	try {
		const p = PNG.sync.read(png);
		src = { width: p.width, height: p.height, data: p.data };
	} catch {
		return [];
	}
	// as wide as asked, but never taller than maxRows text rows
	const w = Math.max(2, Math.min(cols, src.width, Math.round((maxRows * 2 * src.width) / src.height)));
	const h = Math.max(2, Math.round((src.height * w) / src.width / 2) * 2); // even number of pixel rows
	const r = resample(src, w, h);
	for (const bx of boxes) {
		// outline at this resolution, one pixel thick, in the box's color, so it survives the shrinking
		const c = BOX_RGB[bx.color % BOX_RGB.length]!;
		const x0 = Math.max(0, Math.round((bx.rect[0] / 1000) * (w - 1))), y0 = Math.max(0, Math.round((bx.rect[1] / 1000) * (h - 1)));
		const x1 = Math.min(w - 1, Math.round((bx.rect[2] / 1000) * (w - 1))), y1 = Math.min(h - 1, Math.round((bx.rect[3] / 1000) * (h - 1)));
		const put = (x: number, y: number) => {
			const i = (y * w + x) * 4;
			[r.data[i], r.data[i + 1], r.data[i + 2]] = c;
		};
		for (let x = x0; x <= x1; x++) (put(x, y0), put(x, y1));
		for (let y = y0; y <= y1; y++) (put(x0, y), put(x1, y));
	}
	const lines: string[] = [];
	for (let y = 0; y < h; y += 2) {
		let line = "";
		for (let x = 0; x < w; x++) {
			const t = (y * w + x) * 4;
			const b = ((y + 1) * w + x) * 4;
			line += `\x1b[38;5;${xterm256(r.data[t]!, r.data[t + 1]!, r.data[t + 2]!)}m\x1b[48;5;${xterm256(r.data[b]!, r.data[b + 1]!, r.data[b + 2]!)}m▀`;
		}
		lines.push(`${line}\x1b[0m`);
	}
	return lines;
}
