/** Core tests with fake models and temporary files; nothing reads this machine's real sessions. Run: npm test */
import * as path from "node:path";
import { parseHighlight, parseTags, runFreeform, spansFor, splitParagraphs, tagText, toPlain, transcriptContext, wantsHighlight, wantsTag } from "../src/core/actions.ts";

let failed = 0;
const check = (name: string, ok: boolean) => {
	if (!ok) failed++;
	console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
};

const fake = async () => '{"tags":[{"p":1,"kind":"conclusion","label":"Trả lời","why":"Chốt."},{"p":3,"kind":"problem","label":"Chưa chắc","why":"Cần kiểm chứng."},{"p":9,"kind":"x","label":"bad","why":""}]}';
const { tags } = await tagText(fake, "Làm được.\n\nBa cách.\n\nChưa chắc API.");
check("tags keep real paragraphs only", tags.map((t) => t.kind).join() === "conclusion,problem" && splitParagraphs("a\n\nb").length === 2);
check("a one-paragraph answer is not tagged", (await tagText(fake, "one paragraph")).tags.length === 0);
check("an unreadable model reply gives no tags", parseTags("nope", ["a"]).tags.length === 0);

const msgs = [
	{ role: "user" as const, text: "q1" }, { role: "assistant" as const, text: "a1" },
	{ role: "user" as const, text: "q2" }, { role: "assistant" as const, text: "a2 latest" },
];
check("transcript context labels the messages", (transcriptContext(msgs).match(/\[[^\]]+\]/g)?.length ?? 0) >= 4);
check("wantsTag", wantsTag("") && wantsTag("tag it") && !wantsTag("translate it") && !wantsTag("tagline"));
let seen = "";
await runFreeform(async (_sys, user) => ((seen = user), "ok"), msgs, "dịch đoạn gần nhất");
check("a free-form prompt has the instruction and the chat", seen.includes("Instruction: dịch đoạn gần nhất") && seen.includes("a2 latest"));

const doc = toPlain("**Prompt cache** lưu phần tĩnh. Cache giúp giảm chi phí; phần tĩnh nên đặt ở đầu.");
const groups = parseHighlight('{"groups":[{"label":"cache","meaning":"m","terms":["prompt cache","Cache","không có trong văn bản"]},{"label":"phần tĩnh","meaning":"m","terms":["phần tĩnh"]},{"label":"bịa","meaning":"m","terms":["xyz"]}]}', doc);
check("invented phrases and empty groups are dropped", groups.length === 2 && groups[0]!.terms.length === 2);
const spans = spansFor(doc, groups);
check("spans do not overlap", spans.length > 0 && spans.every((x, i) => i === 0 || spans[i - 1]!.end <= x.start));
check("wantsHighlight", wantsHighlight("highlight từ khoá") && wantsHighlight("tô màu các cụm") && !wantsHighlight("dịch sang tiếng Anh"));

// ---- v0.2: colors that persist, jargon memory, steps/evidence, several sessions ----
import * as fs from "node:fs";
import * as os from "node:os";
import { addTerms, forgetTerm, loadMemory, saveMemory } from "../src/core/memory.ts";
import { readSteps, stepLine } from "../src/core/steps.ts";
import { runMulti, splitTerms, glossaryNote, highlightText } from "../src/core/actions.ts";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hot-test-"));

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
const tdir = fs.mkdtempSync(path.join(os.tmpdir(), "hot-img-"));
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
import { plainSentence, sentenceRange } from "../src/core/actions.ts";
import { offsetAt } from "../src/adapters/pi/render.ts";
{
	const pl = toPlain("Caching saves money. A cache miss is billed at the full price. Check the hit rate.");
	const at = pl.indexOf("cache miss");
	const sentence = (i: number) => pl.slice(...sentenceRange(pl, i));
	check("sentence: middle", sentence(at) === "A cache miss is billed at the full price.");
	check("sentence: first", sentence(3) === "Caching saves money.");
	check("sentence: last", sentence(pl.length - 3) === "Check the hit rate.");
	const sp = spansFor(pl, [{ label: "Miss", meaning: "m", terms: ["cache miss", "hit rate"], color: 0 }]);
	const w = 50;
	// find the row and column of "cache miss" by wrapping the same way
	const rows = (await import("@earendil-works/pi-tui")).wrapTextWithAnsi(pl, w);
	const row = rows.findIndex((r) => r.includes("cache miss"));
	const col = rows[row]!.indexOf("cache miss") + 2;
	const under = (x: number, y: number) => {
		const o = offsetAt(pl, w, x, y);
		return o === undefined ? undefined : sp.find((z) => o >= z.start && o < z.end);
	};
	const hit = under(col, row);
	check("click: finds the phrase under the pointer", !!hit && pl.slice(hit.start, hit.end) === "cache miss");
	check("click: plain text is not a phrase", under(0, 0) === undefined);
	check("click: past the end of the line is nothing", offsetAt(pl, w, 200, row) === undefined);
	const answers = ["Using the saved copy fails, so you pay the full price.", '{"same":true,"why":"same facts"}'];
	const seen: string[] = [];
	const r = await plainSentence(async (_sys, user) => (seen.push(user), answers.shift()!), pl, "cache miss", "A cache miss is billed at the full price.");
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
	const [a, b] = sentenceRange(pl, pl.indexOf("cache miss"));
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

// ----- Codex helper sessions are not listed -----
import { listSessions } from "../src/core/transcripts.ts";
{
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "hot-home-"));
	const day = path.join(home, ".codex", "sessions", "2026", "01", "01");
	fs.mkdirSync(day, { recursive: true });
	const meta = (id: string, source: unknown) => `${JSON.stringify({ type: "session_meta", payload: { id, cwd: "/x", source } })}\n`;
	fs.writeFileSync(path.join(day, "rollout-user.jsonl"), meta("user", "exec"));
	fs.writeFileSync(path.join(day, "rollout-guard.jsonl"), meta("guard", { subagent: { other: "guardian" } }));
	check("codex approval-review sessions are skipped", listSessions({ home }).map((x) => x.id).join() === "user");
	fs.rmSync(home, { recursive: true, force: true });
}

// ----- a request sent by an agent reads the chat from before that request -----
import { beforeRequest } from "../src/core/transcripts.ts";
{
	const m = (role: "user" | "assistant", text: string, sec: number) => ({ role, text, ts: new Date(sec * 1000).toISOString() });
	const chat = [m("user", "explain", 1), m("assistant", "the answer", 2), m("user", "use hot on it", 3), m("assistant", "sending…", 4), m("assistant", "sent", 6)];
	check("the sending turn is left out", beforeRequest(chat, 5000).map((x) => x.text).join() === "explain,the answer");
	check("nothing earlier to read: keep the chat", beforeRequest(chat.slice(2), 5000).length === 3);
}

// ----- explain the code that makes X -----
import { findCode, parseCode, safeFile, touchedFiles, wantsCode } from "../src/core/code.ts";
import { codeCard, setNote } from "../src/adapters/pi/render.ts";
{
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hot-code-"));
	fs.mkdirSync(path.join(dir, "src"));
	fs.writeFileSync(path.join(dir, "src", "login.ts"), "export function login() {\n  const x = 1;\n  button.disabled = true;\n  api.post('/login');\n}\n");
	fs.writeFileSync(path.join(dir, ".env"), "KEY=1");
	fs.writeFileSync(path.join(dir, "secrets.json"), "{}");
	fs.writeFileSync(path.join(dir, "other.ts"), "export const y = 2;\n");
	fs.writeFileSync(path.join(os.tmpdir(), "hot-outside.ts"), "x");
	fs.symlinkSync(path.join(os.tmpdir(), "hot-outside.ts"), path.join(dir, "link.ts"));
	check("code request is recognised", wantsCode("giải thích đoạn code tạo ra nút Login") && wantsCode("explain the code that sends the form") && !wantsCode("highlight the keywords"));
	check("secrets, outside files and links out are never read", [".env", "secrets.json", "../hot-outside.ts", "link.ts"].every((f) => safeFile(dir, f) === undefined) && safeFile(dir, "src/login.ts") === path.join("src", "login.ts"));
	const log = path.join(dir, "s.jsonl");
	fs.writeFileSync(log, [
		JSON.stringify({ message: { content: [{ type: "tool_use", name: "Edit", input: { file_path: path.join(dir, "other.ts") } }] } }),
		JSON.stringify({ payload: { type: "custom_tool_call", input: "*** Begin Patch\n*** Update File: src/login.ts\n@@\n" } }),
		JSON.stringify({ message: { content: [{ type: "tool_use", name: "Write", input: { file_path: path.join(dir, ".env") } }] } }),
	].join("\n"));
	check("edited files come from the session, newest first, secrets left out", touchedFiles({ agent: "claude", id: "c", path: log, cwd: dir, mtimeMs: 0 }).join() === `${path.join("src", "login.ts")},other.ts`);
	const reply = '{"found":true,"file":"src/login.ts","start":3,"end":4,"groups":[{"label":"Lock","meaning":"m","lines":[3,99]},{"label":"Send","meaning":"m","lines":[3,4]}]}';
	const code = parseCode(reply, dir, ["src/login.ts"])!;
	check("code lines are copied from the file; invented and repeated line numbers dropped", code.lines.join("|") === "  button.disabled = true;|  api.post('/login');" && code.groups.map((g) => g.lines.join()).join("|") === "3|4");
	check("a file that was not sent is refused", parseCode(reply, dir, ["other.ts"]) === undefined);
	const answers = ['{"found":false}', '{"files":["src/login.ts","../x.ts"]}', reply];
	const found = await findCode(async () => answers.shift()!, "login code", dir, ["other.ts"]);
	check("falls back to the project files when the edits do not have it", found.result?.file === "src/login.ts" && found.result.sent.join() === "other.ts,src/login.ts");
	const theme = { fg: (_c: string, t: string) => t, bg: (_c: string, t: string) => t, bold: (t: string) => t };
	let clicked = 0;
	const card = codeCard({ instruction: "i", code: found.result! }, theme, (_c, line) => (clicked = line));
	const rows = card.render(80).map((l) => l.replace(/\x1b\[[0-9;]*m/g, ""));
	const y = rows.findIndex((l) => l.includes("api.post"));
	card.handleMouse({ type: "click", button: "left", x: 8, y, screenX: 8, screenY: y, width: 80, height: rows.length, shift: false, alt: false, ctrl: false });
	check("clicking a code line reports that line", clicked === 4);
	setNote(found.result!, 4, "Sends the login form.");
	check("an explanation appears under its line", card.render(80).some((l) => l.includes("↳ Sends the login form.")));
	fs.rmSync(dir, { recursive: true, force: true });
	fs.rmSync(path.join(os.tmpdir(), "hot-outside.ts"), { force: true });
}

// ----- the skill is installed with this folder's path -----
import { installSkills } from "../src/core/skills.ts";
{
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "hot-skill-"));
	fs.mkdirSync(path.join(home, ".codex"));
	const said = installSkills(home);
	const text = fs.readFileSync(path.join(home, ".codex", "skills", "hot", "SKILL.md"), "utf8");
	check("skill is installed for the agents that exist, with the path filled in", said.join("|") === "claude: not found, skipped|codex: skill installed" && text.includes("--agent codex") && !text.includes("{{"));
	fs.rmSync(home, { recursive: true, force: true });
}

// ----- web page: search, and a server that only answers its own page -----
import { createServer, searchMessages } from "../src/adapters/web/server.ts";
{
	const home = fs.mkdtempSync(path.join(os.tmpdir(), "hot-web-"));
	const dir = path.join(home, ".claude", "projects", "p");
	fs.mkdirSync(dir, { recursive: true });
	const line = (type: string, text: string) => JSON.stringify({ type, cwd: home, sessionId: "w1", message: { content: [{ type: "text", text }] } });
	fs.writeFileSync(path.join(dir, "w1.jsonl"), [line("user", "why is it slow?"), line("assistant", "The cache has a short TTL. It expires fast.")].join("\n"));
	check("search finds a phrase without caring about case", searchMessages([{ role: "assistant", text: "a **Short TTL** here" }], "short ttl")[0]?.match === "Short TTL");
	const server = createServer({ token: "tok", home, memoryFile: path.join(home, "m.json"), complete: async (system) => (system.startsWith("Do the two") ? '{"same":true}' : "Cached data is kept only briefly.") });
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
	const call = async (name: string, body: object, token = "tok") => {
		const res = await fetch(`${base}/api/${name}`, { method: "POST", headers: { "x-hot-token": token }, body: JSON.stringify(body) });
		return { status: res.status, data: res.headers.get("content-type")?.includes("json") ? ((await res.json()) as any) : undefined };
	};
	check("no token, no chats", (await call("sessions", {}, "nope")).status === 403 && (await fetch(`${base}/`)).status === 403);
	const list = (await call("sessions", {})).data;
	const chat = (await call("session", { session: list[0].key })).data;
	check("chats are listed with a title and opened by key", list.length === 1 && list[0].title === "why is it slow?" && chat.messages.length === 2);
	const plain = chat.messages[1].text as string;
	const at = plain.indexOf("TTL");
	const r = (await call("plain", { session: list[0].key, message: chat.messages[1].key, text: plain, start: at, end: at + 3 })).data;
	check("a clicked phrase rewrites its sentence", plain.slice(r.start, r.end) === "The cache has a short TTL." && r.rewrite === "Cached data is kept only briefly." && r.same);
	check("a path is not accepted as a chat", (await call("session", { session: path.join(dir, "w1.jsonl") })).status === 400);
	server.close();
	fs.rmSync(home, { recursive: true, force: true });
}

// ----- a rewritten fragment does not repeat the article before it -----
import { fitArticle } from "../src/core/actions.ts";
check("no doubled article", fitArticle("I added a mutex here.", "mutex", "a lock") === "lock" && fitArticle("The mutex works.", "The mutex works.", "The lock works.") === "The lock works.");

if (failed) process.exitCode = 1;
