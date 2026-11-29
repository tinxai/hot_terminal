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
import type { Box, ImageData, Step, Tag } from "./types.ts";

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

/** Dim outside the rect (0-1000 coordinates), outline the rect. Returns PNG bytes. */
export function drawBox(img: ImageData, rect: [number, number, number, number]): Buffer | undefined {
	const png = drawBoxRaster(img, rect);
	return png && PNG.sync.write(png);
}

/**
 * The box and some surroundings (its own size again on every side, at least 12% of the picture), cut from the clean picture.
 * `box` is the rect again, in 0-1000 of the crop, so a text renderer can outline it at its own resolution.
 */
export function cleanCrop(img: ImageData, rect: [number, number, number, number]): { png: Buffer; box: [number, number, number, number] } | undefined {
	const raw = decode(img);
	if (!raw) return undefined;
	const r = shrink(raw);
	const bx0 = (rect[0] / 1000) * r.width, by0 = (rect[1] / 1000) * r.height, bx1 = (rect[2] / 1000) * r.width, by1 = (rect[3] / 1000) * r.height;
	const mx = Math.max((bx1 - bx0) * 0.8, r.width * 0.12);
	const my = Math.max((by1 - by0) * 0.8, r.height * 0.12);
	const x0 = Math.max(0, Math.floor(bx0 - mx)), y0 = Math.max(0, Math.floor(by0 - my));
	const x1 = Math.min(r.width, Math.ceil(bx1 + mx)), y1 = Math.min(r.height, Math.ceil(by1 + my));
	const w = x1 - x0, h = y1 - y0;
	const out = new PNG({ width: w, height: h });
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const si = ((y0 + y) * r.width + (x0 + x)) * 4, di = (y * w + x) * 4;
			out.data[di] = r.data[si]!; out.data[di + 1] = r.data[si + 1]!; out.data[di + 2] = r.data[si + 2]!; out.data[di + 3] = 255;
		}
	const box: [number, number, number, number] = [
		Math.round(((bx0 - x0) / w) * 1000), Math.round(((by0 - y0) / h) * 1000), Math.round(((bx1 - x0) / w) * 1000), Math.round(((by1 - y0) / h) * 1000),
	];
	return { png: PNG.sync.write(out), box };
}

function drawBoxRaster(img: ImageData, rect: [number, number, number, number]): PNG | undefined {
	const raw = decode(img);
	if (!raw) return undefined;
	const r = shrink(raw);
	const x1 = Math.round((rect[0] / 1000) * (r.width - 1));
	const y1 = Math.round((rect[1] / 1000) * (r.height - 1));
	const x2 = Math.round((rect[2] / 1000) * (r.width - 1));
	const y2 = Math.round((rect[3] / 1000) * (r.height - 1));
	const t = 3;
	const png = new PNG({ width: r.width, height: r.height });
	for (let y = 0; y < r.height; y++)
		for (let x = 0; x < r.width; x++) {
			const i = (y * r.width + x) * 4;
			const inside = x >= x1 && x <= x2 && y >= y1 && y <= y2;
			const edge = inside && (x < x1 + t || x > x2 - t || y < y1 + t || y > y2 - t);
			if (edge) [png.data[i], png.data[i + 1], png.data[i + 2]] = [255, 45, 45];
			else {
				const k = inside ? 1 : 0.4;
				png.data[i] = r.data[i]! * k;
				png.data[i + 1] = r.data[i + 1]! * k;
				png.data[i + 2] = r.data[i + 2]! * k;
			}
			png.data[i + 3] = 255;
		}
	return png;
}

/** Save the drawn picture and a crop around the box; the file name depends on the content, so the same box is not written twice. */
export function annotate(img: ImageData, box: Box, dir = IMG_DIR): { path: string; crop: string; cropBox: [number, number, number, number] } | undefined {
	const raster = drawBoxRaster(img, box.rect);
	if (!raster) return undefined;
	try {
		fs.mkdirSync(dir, { recursive: true });
		const name = `${crypto.createHash("sha1").update(img.data.slice(0, 4000)).update(box.rect.join(",")).digest("hex").slice(0, 12)}.png`;
		const file = path.join(dir, name);
		const crop = file.replace(/\.png$/, ".crop.png");
		const cc = cleanCrop(img, box.rect);
		if (!cc) return undefined;
		fs.writeFileSync(file, PNG.sync.write(raster));
		fs.writeFileSync(crop, cc.png);
		return { path: file, crop, cropBox: cc.box };
	} catch {
		return undefined;
	}
}

/** Turn the boxes on each tag into saved pictures (tag.shots). */
export function annotateTags(tags: Tag[], steps: Step[], dir = IMG_DIR): void {
	for (const t of tags) {
		for (const b of t.boxes ?? []) {
			const img = steps[b.step - 1]?.image;
			const done = img && annotate(img, b, dir);
			if (done) (t.shots ??= []).push({ path: done.path, note: b.note, crop: done.crop, cropBox: done.cropBox });
		}
		delete t.boxes;
	}
}

const LEVELS = [0, 95, 135, 175, 215, 255];
const nearest = (v: number) => LEVELS.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(LEVELS[best]! - v) ? i : best), 0);
const xterm256 = (r: number, g: number, b: number) => 16 + 36 * nearest(r) + 6 * nearest(g) + nearest(b);

/**
 * A picture as text, two pixels per character cell (upper half block, foreground = top pixel, background = bottom pixel),
 * in 256 colors. Works in any terminal, including ones that swallow real images (Herdr). Coarse, but a box stays easy to see.
 */
export function halfBlocks(png: Buffer, cols = 64, box?: [number, number, number, number], maxRows = 18): string[] {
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
	if (box) {
		// outline at this resolution, one pixel thick, so it survives the shrinking
		const bx0 = Math.max(0, Math.round((box[0] / 1000) * (w - 1))), by0 = Math.max(0, Math.round((box[1] / 1000) * (h - 1)));
		const bx1 = Math.min(w - 1, Math.round((box[2] / 1000) * (w - 1))), by1 = Math.min(h - 1, Math.round((box[3] / 1000) * (h - 1)));
		const red = (x: number, y: number) => {
			const i = (y * w + x) * 4;
			[r.data[i], r.data[i + 1], r.data[i + 2]] = [255, 30, 30];
		};
		for (let x = bx0; x <= bx1; x++) (red(x, by0), red(x, by1));
		for (let y = by0; y <= by1; y++) (red(bx0, y), red(bx1, y));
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
