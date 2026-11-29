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
const tags = await tagText(fake, text);
console.log("tagText:", tags.map((t) => `${t.kind}:${t.preview}`));
console.log("short text ->", (await tagText(fake, "one paragraph")).length, "tags (expect 0)");
console.log("parseTags garbage ->", parseTags("nope", ["a"]).length);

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
