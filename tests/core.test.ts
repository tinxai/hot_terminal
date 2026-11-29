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
