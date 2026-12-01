import * as path from "node:path";
import { parseTags, splitParagraphs, tagText } from "../src/core/actions.ts";
import { lastAssistant, listSessions, readMessages, recentAssistant } from "../src/core/transcripts.ts";

const t0 = Date.now();
const sessions = listSessions({ limit: 30 });
console.log(`listSessions: ${sessions.length} in ${Date.now() - t0}ms`);
const per: Record<string, number> = {};
for (const s of sessions) per[s.agent] = (per[s.agent] ?? 0) + 1;
console.log("by agent:", per);
for (const agent of ["claude", "codex", "pi"] as const) {
	const s = sessions.find((x) => x.agent === agent);
	if (!s) { console.log(`${agent}: no session found`); continue; }
	const t = Date.now();
	const ms = readMessages(s);
	const la = lastAssistant(s);
	const rec = recentAssistant(s, 15);
	const roles = ms.reduce<Record<string, number>>((a, m) => ((a[m.role] = (a[m.role] ?? 0) + 1), a), {});
	console.log(`${agent}: cwd=${path.basename(s.cwd)} msgs=${ms.length} roles=${JSON.stringify(roles)} lastAssistantLen=${la?.text.length ?? 0} recent=${rec.length} (${Date.now() - t}ms)`);
}
// tagText with a fake model
const text = "Làm được.\n\nBa cách.\n\nChưa chắc API.";
const fake = async () => '{"tags":[{"p":1,"kind":"conclusion","label":"Trả lời","why":"Chốt."},{"p":3,"kind":"problem","label":"Chưa chắc","why":"Cần kiểm chứng."},{"p":9,"kind":"x","label":"bad","why":""}]}';
const { tags } = await tagText(fake, text);
console.log("tagText:", tags.map((t) => `${t.kind}:${t.preview}`));
console.log("short text ->", (await tagText(fake, "one paragraph")).tags.length, "tags (expect 0)");
console.log("parseTags garbage ->", parseTags("nope", ["a"]).tags.length);

import { transcriptContext, wantsTag, runFreeform } from "../src/core/actions.ts";
const msgs = [
	{ role: "user" as const, text: "q1" }, { role: "assistant" as const, text: "a1" },
	{ role: "user" as const, text: "q2" }, { role: "assistant" as const, text: "a2 latest" },
];
const ctxText = transcriptContext(msgs);
console.log("context labels:", ctxText.match(/\[[^\]]+\]/g));
console.log("wantsTag:", wantsTag(""), wantsTag("tag it"), wantsTag("translate it"), wantsTag("tagline"));
let seen = "";
await runFreeform(async (sys, user) => ((seen = user), "ok"), msgs, "dịch đoạn gần nhất");
console.log("freeform prompt has instruction + transcript:", seen.includes("Instruction: dịch đoạn gần nhất") && seen.includes("a2 latest"));

import { parseHighlight, spansFor, toPlain, wantsHighlight } from "../src/core/actions.ts";
const doc = toPlain("**Prompt cache** lưu phần tĩnh. Cache giúp giảm chi phí; phần tĩnh nên đặt ở đầu.");
const groups = parseHighlight('{"groups":[{"label":"cache","meaning":"m","terms":["prompt cache","Cache","không có trong văn bản"]},{"label":"phần tĩnh","meaning":"m","terms":["phần tĩnh"]},{"label":"bịa","meaning":"m","terms":["xyz"]}]}', doc);
console.log("groups kept:", groups.map((g) => `${g.label}:${g.terms.length}`), "(expect 2 groups; invented dropped)");
const spans = spansFor(doc, groups);
console.log("spans:", spans.map((s) => `${doc.slice(s.start, s.end)}→g${s.group}`));
console.log("no overlap:", spans.every((s, i) => i === 0 || spans[i - 1]!.end <= s.start));
console.log("wantsHighlight:", wantsHighlight("highlight từ khoá"), wantsHighlight("tô màu các cụm"), wantsHighlight("dịch sang tiếng Anh"));

// ---- v0.2: colors that persist, jargon memory, steps/evidence, several sessions ----
import * as fs from "node:fs";
import * as os from "node:os";
import { assignColors, addTerms, forgetTerm, loadMemory, saveMemory } from "../src/core/memory.ts";
import { readSteps, stepLine } from "../src/core/steps.ts";
import { runMulti, splitTerms, glossaryNote, highlightText } from "../src/core/actions.ts";

const check = (name: string, ok: boolean) => console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "taki-test-"));

// 1) same idea keeps its color across requests; a new idea gets a free one
const mem = loadMemory(path.join(tmp, "m.json"));
const r1 = await highlightText(async () => '{"groups":[{"label":"Cache","meaning":"saved copy","terms":["cache"]},{"label":"Cost","meaning":"price","terms":["price"]}]}', "the cache sets the price", "keywords", { memory: mem, sessionId: "s1" });
const colorOf = (g: { label: string; color?: number }[], l: string) => g.find((x) => x.label === l)?.color;
const r2 = await highlightText(async () => '{"groups":[{"label":"Latency","meaning":"speed","terms":["slow"]},{"label":"cache","meaning":"saved copy","terms":["cache"]}]}', "slow cache", "keywords", { memory: mem, sessionId: "s1" });
check("color kept for same label (case-insensitive)", colorOf(r1.groups, "Cache") === colorOf(r2.groups, "cache"));
check("new idea gets a different color", colorOf(r2.groups, "Latency") !== colorOf(r2.groups, "cache"));
check("spans use the group color", r2.spans.every((s) => [colorOf(r2.groups, "Latency"), colorOf(r2.groups, "cache")].includes(s.group)));
let prompt = "";
await highlightText(async (sys) => ((prompt = sys), '{"groups":[]}'), "x cache", "k", { memory: mem, sessionId: "s1" });
check("known labels are sent to the model", /cache: saved copy/i.test(prompt));
saveMemory(mem, path.join(tmp, "m.json"));
check("memory survives a reload", loadMemory(path.join(tmp, "m.json")).colors.s1?.length === 3);

// 2) glossary
addTerms(mem, ["Prefix", " prefix ", "KV cache"]);
check("glossary dedups and lowercases", mem.glossary.join() === "prefix,kv cache");
check("glossary note lists terms", glossaryNote(mem.glossary).includes("kv cache"));
check("splitTerms strips the TERMS line", JSON.stringify(splitTerms("Hello.\nTERMS: a | b")) === JSON.stringify({ text: "Hello.", terms: ["a", "b"] }));
check("splitTerms leaves plain text alone", splitTerms("no terms here").terms.length === 0);
check("forget removes one", forgetTerm(mem, "prefix") === 1 && mem.glossary.join() === "kv cache");

// 3) several sessions in one prompt
let multi = "";
await runMulti(async (_s, u) => ((multi = u), "ok"), [{ label: "claude · a", msgs: [{ role: "assistant", text: "alpha" }] }, { label: "codex · b", msgs: [{ role: "assistant", text: "beta" }] }], "");
check("multi prompt has both sessions and a default instruction", multi.includes("Session 1: claude · a") && multi.includes("Session 2: codex · b") && multi.includes("Instruction: summarize"));

// 4) steps from a synthetic Claude transcript + evidence lines
const f = path.join(tmp, "c.jsonl");
const row = (o: unknown) => JSON.stringify(o);
fs.writeFileSync(
	f,
	[
		row({ type: "user", cwd: "/x", sessionId: "c1", message: { role: "user", content: "old question" } }),
		row({ type: "assistant", cwd: "/x", sessionId: "c1", message: { content: [{ type: "tool_use", id: "t0", name: "Bash", input: { command: "echo old" } }] } }),
		row({ type: "user", cwd: "/x", sessionId: "c1", message: { role: "user", content: "fix the login" } }),
		row({ type: "assistant", cwd: "/x", sessionId: "c1", message: { content: [{ type: "tool_use", id: "t1", name: "Edit", input: { file_path: "src/auth.ts" } }, { type: "tool_use", id: "t2", name: "Bash", input: { command: "npm test" } }] } }),
		row({ type: "user", cwd: "/x", sessionId: "c1", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: "Tests: 12 passed, 0 failed", is_error: false }] } }),
	].join("\n"),
);
const steps = readSteps({ agent: "claude", id: "c1", path: f, cwd: "/x", mtimeMs: 0 });
check("only the latest turn's steps", steps.length === 2 && steps[0]!.kind === "edit" && steps[1]!.kind === "run");
check("result line comes from the real output", stepLine(steps[1]!).includes("12 passed"));
const ev = parseTags('{"tags":[{"p":1,"kind":"conclusion","label":"Fixed","why":"w","steps":[2,9],"missing":"lint was not run"},{"p":2,"kind":"info","label":"x","why":"y"}],"defined":["jwt"]}', ["a", "b"], steps);
check("evidence keeps real steps, drops invented ones", ev.tags[0]!.evidence?.length === 1 && ev.tags[0]!.evidence![0]!.includes("npm test"));
check("missing claim and defined terms parsed", ev.tags[0]!.missing === "lint was not run" && ev.terms[0] === "jwt");
check("no steps => no evidence or missing", parseTags('{"tags":[{"p":1,"kind":"info","label":"x","why":"y","steps":[1],"missing":"z"}]}', ["a"], []).tags[0]!.missing === undefined);
fs.rmSync(tmp, { recursive: true, force: true });

// ---- v0.3: boxes on screenshots ----
import { PNG } from "pngjs";
import { annotateShots, drawBoxes, halfBlocks, itemsFromGroups, itemsFromTags } from "../src/core/annotate.ts";
import { parseBox } from "../src/core/actions.ts";

const px = new PNG({ width: 200, height: 100 });
px.data.fill(255);
const shot = { data: PNG.sync.write(px).toString("base64"), mime: "image/png" };
const imgSteps = [{ kind: "other" as const, tool: "screenshot", summary: "screenshot", output: "", failed: false, image: { ...shot, width: 200, height: 100 } }, { kind: "run" as const, tool: "Bash", summary: "ls", output: "", failed: false }];
// the model answers in pixels of the 200x100 picture; boxes are stored as 0-1000 fractions
check("good box kept, pixels turned into fractions", parseBox({ step: 1, box: [50, 20, 150, 60], note: "button" }, imgSteps)?.rect.join() === "250,200,750,600");
check("box on a step without a picture dropped", !parseBox({ step: 2, box: [50, 20, 150, 60] }, imgSteps));
check("reversed box dropped", !parseBox({ step: 1, box: [150, 60, 50, 20] }, imgSteps));
check("whole-picture box dropped", !parseBox({ step: 1, box: [0, 0, 200, 100] }, imgSteps));
check("invisible box dropped, thin link-sized box kept", !parseBox({ step: 1, box: [10, 10, 10.4, 10.4] }, imgSteps) && !!parseBox({ step: 1, box: [20, 50, 180, 52] }, imgSteps));
check("out-of-range numbers are clamped", parseBox({ step: 1, box: [-50, 20, 100, 400] }, imgSteps)?.rect.join() === "0,200,500,1000");
const drawn = PNG.sync.read(drawBoxes(shot, [{ rect: [250, 250, 750, 750], color: 0 }])!);
const at = (x: number, y: number, c = 0) => drawn.data[(y * drawn.width + x) * 4 + c]!;
check("outside the box is dimmed, inside stays", at(2, 2) < 200 && at(100, 50) === 255);
check("the outline has the palette color of its tag", at(Math.round(0.5 * 199), Math.round(0.25 * 99) + 2, 2) === 175 && at(Math.round(0.5 * 199), Math.round(0.25 * 99) + 2, 0) === 0);
const two = PNG.sync.read(drawBoxes(shot, [{ rect: [50, 100, 400, 800], color: 0 }, { rect: [600, 100, 950, 800], color: 1 }])!);
const px2 = (x: number, y: number) => [two.data[(y * 200 + x) * 4], two.data[(y * 200 + x) * 4 + 1], two.data[(y * 200 + x) * 4 + 2]].join();
check("one picture can carry several boxes in different colors", px2(Math.round(0.225 * 199), 10 + 1) !== px2(Math.round(0.775 * 199), 10 + 1) && at(0, 0) < 200);
const tdir = fs.mkdtempSync(path.join(os.tmpdir(), "taki-img-"));
const tg = [
	{ kind: "conclusion" as const, label: "a", why: "y", preview: "z", color: 0, boxes: [{ step: 1, rect: [100, 100, 400, 500] as [number, number, number, number], note: "left" }] },
	{ kind: "info" as const, label: "b", why: "y", preview: "z", color: 1, boxes: [{ step: 1, rect: [600, 100, 900, 500] as [number, number, number, number], note: "right" }] },
];
const shots = annotateShots(itemsFromTags(tg), imgSteps, tdir);
check("two tags on one picture give one shot with two legend entries", shots.length === 1 && shots[0]!.legend.length === 2 && shots[0]!.legend[0]!.color === 0 && shots[0]!.legend[1]!.color === 1);
check("shot and crop files exist", fs.existsSync(shots[0]!.path) && fs.existsSync(shots[0]!.crop!));
check("crop covers both boxes and is smaller than the picture", PNG.sync.read(fs.readFileSync(shots[0]!.crop!)).width <= 200 && shots[0]!.cropBoxes!.length === 2);
check("text rendering is never taller than 18 rows", (() => { const t = new PNG({ width: 60, height: 120 }); t.data.fill(200); return halfBlocks(PNG.sync.write(t), 72).length <= 18; })());
check("text rendering outlines each box in its color", (() => { const t = new PNG({ width: 80, height: 40 }); t.data.fill(255); const l = halfBlocks(PNG.sync.write(t), 72, [{ rect: [100, 250, 400, 750], color: 0 }, { rect: [600, 250, 900, 750], color: 1 }]).join(""); return l.includes("38;5;25m") && l.includes("38;5;130m"); })());
check("tags with boxes get distinct colors from parseTags", (() => { const r = parseTags(JSON.stringify({ tags: [{ p: 1, kind: "info", label: "a", why: "w", steps: [1], boxes: [{ step: 1, box: [50, 20, 150, 60], note: "n" }] }, { p: 2, kind: "info", label: "b", why: "w", steps: [1], boxes: [{ step: 1, box: [10, 60, 60, 90], note: "m" }] }] }), ["a", "b"], imgSteps); return r.tags[0]!.color === 0 && r.tags[1]!.color === 1; })());
check("highlight groups can carry boxes in the group color", (() => { const g = parseHighlight(JSON.stringify({ groups: [{ label: "Cache", meaning: "m", terms: ["cache"], boxes: [{ step: 1, box: [50, 20, 150, 60], note: "n" }] }] }), "the cache", imgSteps); g[0]!.color = 3; return itemsFromGroups(g)[0]!.color === 3; })());
// the model only receives pictures when vision is on
let got = -1;
const spy = async (_s: string, _u: string, _sig?: AbortSignal, im?: unknown[]) => ((got = im?.length ?? 0), '{"tags":[]}');
await tagText(spy, "one\n\ntwo", { steps: imgSteps, vision: true });
const withVision = got;
await tagText(spy, "one\n\ntwo", { steps: imgSteps, vision: false });
check("pictures sent only with vision", withVision === 1 && got === 0);
let sentPrompt = "";
await tagText(async (_s, u) => ((sentPrompt = u), '{"tags":[]}'), "one\n\ntwo", { steps: imgSteps, vision: true });
check("prompt tells the model the picture size", /\[image #1, 200×100 px\]/.test(sentPrompt));
// a Claude tool_result with an image block
const cf = path.join(tdir, "c.jsonl");
fs.writeFileSync(cf, [
	JSON.stringify({ type: "user", message: { role: "user", content: "look" } }),
	JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "i1", name: "Read", input: { file_path: "/x/shot.png" } }] } }),
	JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "i1", content: [{ type: "image", source: { type: "base64", media_type: "image/png", data: shot.data } }] }] } }),
].join("\n"));
const ist = readSteps({ agent: "claude", id: "c", path: cf, cwd: "/x", mtimeMs: 0 });
check("image read from a Claude tool result", ist.length === 1 && ist[0]!.kind === "read" && ist[0]!.image?.data === shot.data);
fs.rmSync(tdir, { recursive: true, force: true });

// ----- plain: click a phrase, get its sentence without it -----
import { plainSentence, sentenceAround } from "../src/core/actions.ts";
import { spanAt } from "../src/adapters/pi/render.ts";
{
	const pl = toPlain("Caching saves money. A cache miss is billed at the full price. Check the hit rate.");
	const at = pl.indexOf("cache miss");
	check("sentenceAround: middle sentence", sentenceAround(pl, at) === "A cache miss is billed at the full price.");
	check("sentenceAround: first sentence", sentenceAround(pl, 3) === "Caching saves money.");
	check("sentenceAround: last sentence", sentenceAround(pl, pl.length - 3) === "Check the hit rate.");
	const sp = spansFor(pl, [{ label: "Miss", meaning: "m", terms: ["cache miss", "hit rate"], color: 0 }]);
	const w = 50;
	// find the row and column of "cache miss" by wrapping the same way
	const rows = (await import("@earendil-works/pi-tui")).wrapTextWithAnsi(pl, w);
	const row = rows.findIndex((r) => r.includes("cache miss"));
	const col = rows[row]!.indexOf("cache miss") + 2;
	const hit = spanAt(pl, sp, w, col, row);
	check("spanAt finds the phrase under the pointer", !!hit && pl.slice(hit.start, hit.end) === "cache miss");
	check("spanAt: plain text is not a hit", spanAt(pl, sp, w, 0, 0) === undefined);
	check("spanAt: past the end of the line is not a hit", spanAt(pl, sp, w, 200, row) === undefined);
	const answers = ["Using the saved copy fails, so you pay the full price.", '{"same":true,"why":"same facts"}'];
	const seen: string[] = [];
	const r = await plainSentence(async (sys, user) => (seen.push(user), answers.shift()!), pl, "cache miss", "A cache miss is billed at the full price.");
	check("plainSentence returns rewrite and a same-meaning check", r.rewrite.startsWith("Using the saved copy") && r.same === true && seen.length === 2 && /Term to remove: cache miss/.test(seen[0]!));
	const bad = await plainSentence(async () => "CANNOT: the term is the whole point", pl, "cache miss", "A cache miss is billed.");
	check("plainSentence passes on CANNOT", bad.rewrite === "" && /whole point/.test(bad.note));
	const diff = ["Something else entirely.", '{"same":false,"why":"dropped the price"}'];
	const d = await plainSentence(async () => diff.shift()!, pl, "cache miss", "x.");
	check("plainSentence reports a differing meaning", d.same === false && /price/.test(d.note));
}

// ----- plain, in place: the sentence is replaced inside the passage -----
import { clearSwap, setSwap, swapsOf, viewOf } from "../src/adapters/pi/render.ts";
{
	const pl = "Caching saves money. A cache miss is billed at the full price. Check the hit rate.";
	const sp = spansFor(pl, [{ label: "g", meaning: "m", terms: ["cache miss", "hit rate", "money"], color: 0 }]);
	const [a, b] = (await import("../src/core/actions.ts")).sentenceRange(pl, pl.indexOf("cache miss"));
	check("sentenceRange excludes the neighbours", pl.slice(a, b) === "A cache miss is billed at the full price.");
	const v0 = viewOf(pl, sp, []);
	check("view without swaps is the passage", v0.text === pl && v0.spans.length === 3 && v0.marks.length === 0);
	const sw = { start: a, end: b, original: pl.slice(a, b), text: "Using the saved copy fails, so you pay the full price.", state: "same" as const, note: "" };
	const v = viewOf(pl, sp, [sw]);
	check("view replaces only that sentence", v.text === "Caching saves money. Using the saved copy fails, so you pay the full price. Check the hit rate.");
	check("spans outside the sentence move with the text", v.spans.map((s) => v.text.slice(s.start, s.end)).join("|") === "money|hit rate" && v.spans.every((s) => pl.slice(s.os, s.os + 3) === v.text.slice(s.start, s.start + 3)));
	check("one mark covers the new sentence", v.marks.length === 1 && v.text.slice(v.marks[0]!.start, v.marks[0]!.end) === sw.text);
	setSwap(pl, sw);
	check("swap store keeps and clears", swapsOf(pl).length === 1 && (clearSwap(pl, a), swapsOf(pl).length === 0));
}
