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

/** Area-average downscale to at most MAX_W wide. */
function shrink(r: Raster): Raster {
	if (r.width <= MAX_W) return r;
	const scale = r.width / MAX_W;
	const w = MAX_W;
	const h = Math.max(1, Math.round(r.height / scale));
	const out = new Uint8Array(w * h * 4);
	for (let y = 0; y < h; y++) {
		const y0 = Math.floor(y * scale);
		const y1 = Math.min(r.height, Math.max(y0 + 1, Math.floor((y + 1) * scale)));
		for (let x = 0; x < w; x++) {
			const x0 = Math.floor(x * scale);
			const x1 = Math.min(r.width, Math.max(x0 + 1, Math.floor((x + 1) * scale)));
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
	return PNG.sync.write(png);
}

/** Save the drawn picture; the file name depends on the content, so the same box is not written twice. */
export function annotate(img: ImageData, box: Box, dir = IMG_DIR): string | undefined {
	const png = drawBox(img, box.rect);
	if (!png) return undefined;
	try {
		fs.mkdirSync(dir, { recursive: true });
		const name = `${crypto.createHash("sha1").update(img.data.slice(0, 4000)).update(box.rect.join(",")).digest("hex").slice(0, 12)}.png`;
		const file = path.join(dir, name);
		fs.writeFileSync(file, png);
		return file;
	} catch {
		return undefined;
	}
}

/** Turn the boxes on each tag into saved pictures (tag.shots). */
export function annotateTags(tags: Tag[], steps: Step[], dir = IMG_DIR): void {
	for (const t of tags) {
		for (const b of t.boxes ?? []) {
			const img = steps[b.step - 1]?.image;
			const file = img && annotate(img, b, dir);
			if (file) (t.shots ??= []).push({ path: file, note: b.note });
		}
		delete t.boxes;
	}
}
