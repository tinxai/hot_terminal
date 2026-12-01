/**
 * Actions: each is "build a prompt, call a model, parse the result".
 * Adding another action (rewrite, translate...) means adding an entry here; adapters stay thin.
 */
import { assignColors, conceptsOf, type Memory } from "./memory.ts";
import { prepare } from "./annotate.ts";
import { imagesOf, stepLine, stepsForPrompt } from "./steps.ts";
import type { Box, Complete, Kind, Msg, Step, Tag } from "./types.ts";

export const KIND_LIST: Kind[] = ["steps", "result", "conclusion", "problem", "decision", "info"];

export function splitParagraphs(text: string): string[] {
	return text
		.split(/\n\s*\n/)
		.map((s) => s.trim())
		.filter(Boolean);
}

function preview(p: string): string {
	const flat = p.replace(/^#+\s*/, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
	return flat.length > 70 ? `${flat.slice(0, 67)}…` : flat;
}

/** Tells the model which jargon the reader has already seen explained. */
export function glossaryNote(glossary: string[] | undefined): string {
	if (!glossary?.length) return "";
	return `\nTerms the reader already knows (use them freely, do not define them again): ${glossary.slice(-80).join(", ")}.`;
}

/** Splits a trailing "TERMS: a | b" line off a free-form answer. */
export function splitTerms(raw: string): { text: string; terms: string[] } {
	const m = raw.match(/\n?[ \t]*TERMS:[ \t]*([^\n]*)\s*$/);
	if (!m) return { text: raw.trim(), terms: [] };
	const terms = m[1]!.split("|").map((t) => t.trim()).filter(Boolean).slice(0, 5);
	return { text: raw.slice(0, m.index).trim(), terms };
}

// ---------- tag ----------

export const TAG_SYSTEM = `You label the paragraphs of an AI coding assistant's answer so a human can skim it.
The input paragraphs are numbered like [1], [2].
Tag only paragraphs that carry the answer; skip headings, greetings, filler and anything trivial. Tag at most 8 paragraphs.
Prefer a specific kind over "info"; use "info" only for background that fits nothing else.
Reply with JSON only:
{"tags":[{"p":1,"kind":"steps|result|conclusion|problem|decision|info","label":"max 4 words","why":"one short sentence: what this paragraph is for and why it matters; define any jargon"}]}
Add a top-level "defined":["term"] listing the jargon terms your "why" sentences explained (max 5, empty if none).
Write label and why in the same language as the paragraph.
kinds: steps = how-to or list of actions; result = a measured or observed outcome; conclusion = final answer or recommendation;
problem = error, risk, caveat or unknown; decision = a choice the user must make; info = background.`;

/** Appended to TAG_SYSTEM when the transcript has tool calls to point at. */
export const EVIDENCE_SYSTEM = `
The user message also lists the steps (tool calls) the agent ran, numbered like [1], [2].
For a paragraph that claims something about the work (a fix, a passing test, a found cause, a changed file), add "steps":[numbers of the steps that directly back that claim]
and, if part of the claim is not shown by any step, "missing":"short phrase of what is not shown". Use only the given numbers. Leave both out for paragraphs that make no such claim.`;

/** Appended as well when steps carry pictures the model can see. */
export const IMAGE_SYSTEM = `
Some steps end with [image #k, W×H px]; those pictures are attached in that order.
Whenever a paragraph's "steps" include a step that has a picture, look at that picture and add "boxes" to the paragraph:
[{"step":N,"box":[x1,y1,x2,y2],"note":"what is visible there, max 8 words"}]
The box goes around the part of the picture that shows what the paragraph claims (the object, button, text or message it talks about).
It is in pixels of that picture, with (0,0) at its top-left corner, so x is below W and y is below H. Keep it tight.
Leave "boxes" out only if nothing in the picture relates to the paragraph. At most 3 boxes per paragraph; a picture can carry boxes of several paragraphs.`;

/** A box is kept only if it is a real, reasonably sized region of a step that has a picture. */
export function parseBox(b: any, steps: Step[]): Box | undefined {
	const step = Number(b?.step);
	const r = Array.isArray(b?.box) ? b.box.map(Number) : [];
	if (!Number.isInteger(step) || !steps[step - 1]?.image || r.length !== 4 || r.some((n: number) => !Number.isFinite(n))) return undefined;
	const { width: w, height: h } = steps[step - 1]!.image!;
	if (!w || !h) return undefined;
	// the model answers in pixels of the picture it saw; keep fractions (0-1000) so the box fits any copy of the picture
	const clamp = (n: number, max: number) => Math.round((Math.max(0, Math.min(max, n)) / max) * 1000);
	const [x1, y1, x2, y2] = [clamp(r[0], w), clamp(r[1], h), clamp(r[2], w), clamp(r[3], h)] as [number, number, number, number];
	if (x2 <= x1 || y2 <= y1) return undefined;
	const area = ((x2 - x1) * (y2 - y1)) / 1e6;
	// a link or a label is thin, so only reject what cannot be seen at all (under 5 units wide or tall, about half a percent) or points at nothing (over 60%)
	if (x2 - x1 < 5 || y2 - y1 < 5 || area > 0.6) return undefined;
	return { step, rect: [x1, y1, x2, y2], note: String(b?.note ?? "").slice(0, 60) };
}

export interface TagResult {
	tags: Tag[];
	terms: string[];
}

export function parseTags(raw: string, paragraphs: string[], steps: Step[] = []): TagResult {
	const m = raw.match(/\{[\s\S]*\}/);
	if (!m) return { tags: [], terms: [] };
	let obj: any;
	try {
		obj = JSON.parse(m[0]);
	} catch {
		return { tags: [], terms: [] };
	}
	const rows: { p: number; tag: Tag }[] = [];
	for (const t of Array.isArray(obj?.tags) ? obj.tags : []) {
		const p = Number(t?.p);
		if (!Number.isInteger(p) || p < 1 || p > paragraphs.length) continue;
		const kind: Kind = KIND_LIST.includes(t.kind) ? t.kind : "info";
		const tag: Tag = { kind, label: String(t.label ?? "").slice(0, 40), why: String(t.why ?? "").slice(0, 300), preview: preview(paragraphs[p - 1]!) };
		// evidence lines come from the real steps; a number the model invented is dropped
		const ids: number[] = [...new Set<number>((Array.isArray(t.steps) ? t.steps : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= steps.length);
		if (ids.length) tag.evidence = ids.slice(0, 3).map((n) => stepLine(steps[n - 1]!));
		if (typeof t.missing === "string" && t.missing.trim() && steps.length) tag.missing = t.missing.trim().slice(0, 100);
		const boxes = (Array.isArray(t.boxes) ? t.boxes : []).map((b: any) => parseBox(b, steps)).filter(Boolean).slice(0, 3) as Box[];
		if (boxes.length) tag.boxes = boxes;
		rows.push({ p, tag });
	}
	// a tag with boxes gets a palette color, so the tag and its boxes on the picture can be matched by color
	let color = 0;
	const sorted = rows.sort((a, b) => a.p - b.p).map((r) => r.tag);
	for (const t of sorted) if (t.boxes?.length) t.color = color++ % 6;
	const terms = (Array.isArray(obj?.defined) ? obj.defined : []).map((x: unknown) => String(x).trim()).filter(Boolean).slice(0, 5);
	return { tags: sorted, terms };
}

/** Tag a passage. No tags when it is too short to be worth tagging. */
export async function tagText(complete: Complete, text: string, opts: { signal?: AbortSignal; steps?: Step[]; glossary?: string[]; vision?: boolean } = {}): Promise<TagResult> {
	const paragraphs = splitParagraphs(text);
	if (paragraphs.length < 2) return { tags: [], terms: [] };
	// pictures are only used when the model can see them
	// the model gets each picture at a known size, and answers in pixels of that picture
	const steps = (opts.steps ?? []).map((s) => (!s.image ? s : opts.vision ? { ...s, image: prepare(s.image) } : { ...s, image: undefined }));
	const images = imagesOf(steps);
	const numbered = paragraphs.map((p, i) => `[${i + 1}] ${p}`).join("\n\n").slice(0, 12000);
	const user = steps.length ? `${numbered}\n\nSteps the agent ran this turn:\n${stepsForPrompt(steps)}` : numbered;
	const system = TAG_SYSTEM + (steps.length ? EVIDENCE_SYSTEM : "") + (images.length ? IMAGE_SYSTEM : "") + glossaryNote(opts.glossary);
	const raw = await complete(system, user, opts.signal, images.length ? images : undefined);
	return parseTags(raw, paragraphs, steps);
}

// ---------- explain ----------

export const EXPLAIN_SYSTEM = `You explain terms and passages from a coding agent's output to a developer who may not know the jargon.
Start with the plain meaning in one or two sentences, then what it means in this context, then a tiny concrete example if useful.
Be brief. Answer in the language the user writes in (default: the language of the selected text).`;

export function explainPrompt(answerContext: string, selection: string, history: { role: "user" | "assistant"; text: string }[]): string {
	const convo = history.map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.text}`).join("\n\n");
	return `The assistant's last answer (context):\n"""\n${answerContext.slice(0, 6000)}\n"""\n\nSelected text:\n"""\n${selection.slice(0, 3000)}\n"""\n\nConversation so far:\n${convo}`;
}

// ---------- free-form: the user types what they want done with a session ----------

export const FREEFORM_SYSTEM = `You see the recent transcript of a conversation between a user and a coding agent (oldest to newest).
The reader now gives you an instruction about it. "The latest/recent chat" or "that answer" means the most recent assistant message unless the instruction says otherwise.
Do exactly what is asked. Write in the language of the instruction unless it asks for another language. Output the result only, with no preamble.
Guidelines for common requests:
- explain: plain meaning first, then what it means in this context, a tiny example if useful; define jargon.
- rewrite or make it more natural: remove stock AI phrasing (filler openers and closers, "delve", needless rule-of-three lists, hedging, overused bold, emoji and em dashes); keep meaning, facts, numbers, names, code and links exactly.
- translate: keep markdown structure, code blocks, paths, commands and identifiers unchanged; leave technical terms people normally keep in English.
- highlight or find hard words: reproduce the passage with the difficult terms in **bold**, then list each term with a one-line plain meaning.
- summarize: at most three short sentences, conclusion first.
If your answer defines or explains jargon terms, end with one last line "TERMS: term1 | term2" naming them (max 5). Omit that line otherwise.`;

export const MULTI_SYSTEM_NOTE = `
The transcript has several sessions, each under a header like "=== Session 2: claude · my-app ===". Say which session each point comes from (use the session number or name). If the instruction is empty or just "summarize", give one short paragraph per session, then one line on how they relate.`;

const ORDINAL = ["most recent", "2nd most recent", "3rd most recent"];

/** Last messages of a session as prompt text, oldest first, each capped so one long reply cannot crowd out the rest. */
export function transcriptContext(msgs: Msg[], opts: { last?: number; perMessage?: number; total?: number } = {}): string {
	const tail = msgs.slice(-(opts.last ?? 10));
	let seenAssistant = 0;
	const labels = tail
		.slice()
		.reverse()
		.map((m) => (m.role === "assistant" ? `assistant (${ORDINAL[seenAssistant++] ?? `${seenAssistant}th most recent`})` : "user"))
		.reverse();
	const parts = tail.map((m, i) => `[${labels[i]}]\n${m.text.slice(0, opts.perMessage ?? 5000)}`);
	let out = parts.join("\n\n");
	const cap = opts.total ?? 16000;
	if (out.length > cap) out = out.slice(out.length - cap); // keep the newest part
	return out;
}

export interface Answer {
	text: string;
	terms: string[];
}

export async function runFreeform(complete: Complete, msgs: Msg[], instruction: string, opts: { signal?: AbortSignal; glossary?: string[] } = {}): Promise<Answer> {
	const user = `Transcript:\n"""\n${transcriptContext(msgs)}\n"""\n\nInstruction: ${instruction}`;
	return splitTerms(await complete(FREEFORM_SYSTEM + glossaryNote(opts.glossary), user, opts.signal));
}

/** The same request over several sessions at once: each contributes its last few messages. */
export async function runMulti(
	complete: Complete,
	parts: { label: string; msgs: Msg[] }[],
	instruction: string,
	opts: { signal?: AbortSignal; glossary?: string[] } = {},
): Promise<Answer> {
	const each = Math.floor(14000 / Math.max(1, parts.length));
	const body = parts
		.map((p, i) => `=== Session ${i + 1}: ${p.label} ===\n${transcriptContext(p.msgs, { last: 4, perMessage: Math.min(2500, each), total: each })}`)
		.join("\n\n");
	const user = `Transcript:\n"""\n${body}\n"""\n\nInstruction: ${instruction.trim() || "summarize"}`;
	return splitTerms(await complete(FREEFORM_SYSTEM + MULTI_SYSTEM_NOTE + glossaryNote(opts.glossary), user, opts.signal));
}

/** Empty instruction, or one that starts with "tag", means: label the paragraphs of the latest answer. */
export function wantsTag(instruction: string): boolean {
	return !instruction.trim() || /^tag\b/i.test(instruction.trim());
}

// ---------- highlight: same color for phrases that mean the same thing ----------

export interface HlGroup {
	label: string;
	meaning: string;
	terms: string[];
	/** Palette slot; stays the same for the same idea across requests in a session. */
	color?: number;
	/** Where this idea shows up in a picture of the session, in the same color. */
	boxes?: Box[];
}
export interface Span {
	start: number;
	end: number;
	group: number;
}

export const HIGHLIGHT_SYSTEM = `You choose phrases to highlight in a passage so a reader can follow its chain of reasoning.
The reader says what to look for (keywords, hard terms, causes, decisions...). Group phrases that mean the same thing or point to the same idea
(synonyms, abbreviations, repeated mentions in different words); each group will get one color.
Rules:
- At most 6 groups, 2 to 8 phrases each, ordered by where the group first appears.
- Every phrase must be copied exactly from the passage (same characters, same language), usually 1 to 4 words.
- Prefer ideas that come back in different places; skip phrases that appear only as filler.
Reply with JSON only:
{"groups":[{"label":"2-3 words","meaning":"one short sentence in the passage's language","terms":["phrase","phrase"]}]}`;

/** Appended when the session has pictures: the same groups can also be found in them. */
export const HIGHLIGHT_IMAGE_SYSTEM = `
The user message also lists steps of the session; some end with [image #k, W×H px] and those pictures are attached in that order.
Look at each picture for every group. Whenever the idea of a group is visible in a picture, you must add "boxes":[{"step":N,"box":[x1,y1,x2,y2],"note":"what is visible there, max 8 words"}] to that group.
The box is in pixels of that picture, (0,0) at its top-left corner, tight around the thing. Use only pictures where the idea really shows; at most 3 boxes per group.`;

/** Highlighting works on plain text, so markdown markers do not get in the way of matching. */
export function toPlain(text: string): string {
	return text.replace(/\*\*|__|`/g, "").replace(/^#{1,6}\s+/gm, "");
}

export function parseHighlight(raw: string, plain: string, steps: Step[] = []): HlGroup[] {
	const m = raw.match(/\{[\s\S]*\}/);
	if (!m) return [];
	let obj: any;
	try {
		obj = JSON.parse(m[0]);
	} catch {
		return [];
	}
	const lower = plain.toLowerCase();
	const out: HlGroup[] = [];
	for (const g of Array.isArray(obj?.groups) ? obj.groups : []) {
		const terms: string[] = [...new Set<string>((Array.isArray(g?.terms) ? g.terms : []).map((t: unknown) => String(t).trim()))]
			.filter((t) => t.length >= 2 && lower.includes(t.toLowerCase()));
		if (!terms.length) continue; // phrases the model invented do not appear in the text: drop them
		const boxes = (Array.isArray(g?.boxes) ? g.boxes : []).map((b: any) => parseBox(b, steps)).filter(Boolean).slice(0, 3) as Box[];
		out.push({ label: String(g.label ?? "").slice(0, 30), meaning: String(g.meaning ?? "").slice(0, 160), terms, ...(boxes.length ? { boxes } : {}) });
		if (out.length >= 6) break;
	}
	return out;
}

/** Non-overlapping spans, longest phrase wins when two overlap. */
export function spansFor(plain: string, groups: HlGroup[]): Span[] {
	const lower = plain.toLowerCase();
	const cands: Span[] = [];
	groups.forEach((g, gi) => {
		for (const term of g.terms) {
			const t = term.toLowerCase();
			for (let i = lower.indexOf(t); i >= 0; i = lower.indexOf(t, i + t.length)) cands.push({ start: i, end: i + t.length, group: g.color ?? gi });
		}
	});
	cands.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
	const taken = new Uint8Array(plain.length);
	const out: Span[] = [];
	for (const c of cands) {
		let free = true;
		for (let i = c.start; i < c.end; i++) if (taken[i]) free = false;
		if (!free) continue;
		taken.fill(1, c.start, c.end);
		out.push(c);
	}
	return out.sort((a, b) => a.start - b.start);
}

export interface Highlighted {
	plain: string;
	groups: HlGroup[];
	spans: Span[];
}

export async function highlightText(
	complete: Complete,
	text: string,
	instruction: string,
	opts: { signal?: AbortSignal; memory?: Memory; sessionId?: string; steps?: Step[]; vision?: boolean } = {},
): Promise<Highlighted> {
	const plain = toPlain(text);
	const known = opts.memory && opts.sessionId ? conceptsOf(opts.memory, opts.sessionId) : [];
	const note = known.length
		? `\nIdeas already highlighted earlier in this conversation (reader knows them by label and color). When a phrase expresses one of them, put it in a group with that exact label; never reuse a label for a different idea:\n${known.map((k) => `- ${k.label}: ${k.meaning}`).join("\n")}`
		: "";
	const steps = (opts.steps ?? []).map((s) => (!s.image ? s : opts.vision ? { ...s, image: prepare(s.image) } : { ...s, image: undefined }));
	const images = imagesOf(steps);
	const pics = images.length ? `\n\nSteps of the session:\n${stepsForPrompt(steps)}` : "";
	const raw = await complete(
		HIGHLIGHT_SYSTEM + (images.length ? HIGHLIGHT_IMAGE_SYSTEM : "") + note,
		`Highlight: ${instruction}\n\nPassage:\n"""\n${plain.slice(0, 12000)}\n"""${pics}`,
		opts.signal,
		images.length ? images : undefined,
	);
	const groups = parseHighlight(raw, plain, steps);
	if (opts.memory && opts.sessionId) assignColors(opts.memory, opts.sessionId, groups);
	return { plain, groups, spans: spansFor(plain, groups) };
}

// ---------- plain: click a jargon phrase, get its sentence back without it ----------

/** Start and end of the sentence that contains the character at `offset` (sentences end at . ! ? or a line break). */
export function sentenceRange(plain: string, offset: number): [number, number] {
	let a = offset;
	while (a > 0 && !/[.!?。]\s|\n/.test(plain.slice(a - 2, a)) && plain[a - 1] !== "\n") a--;
	let b = offset;
	while (b < plain.length && !/[.!?。]/.test(plain[b]!) && plain[b] !== "\n") b++;
	b = Math.min(plain.length, b + 1);
	while (a < b && /\s/.test(plain[a]!)) a++;
	while (b > a && /\s/.test(plain[b - 1]!)) b--;
	return [a, b];
}

/** The sentence that contains the character at `offset`. */
export function sentenceAround(plain: string, offset: number): string {
	const [a, b] = sentenceRange(plain, offset);
	return plain.slice(a, b);
}

export const PLAIN_SYSTEM = `You rewrite one sentence so that it no longer contains a given term (jargon) and still means the same.
The context is only there to help you understand; do not rewrite it.
Rules:
- Do not use the term, and do not swap it for another term that is just as technical. Say the idea in plain everyday words, inside the sentence. The sentence may get longer.
- Keep every fact, number and name that is not the term. Do not add new claims.
- Same language as the sentence.
- If the sentence cannot keep its meaning without the term, reply exactly: CANNOT: <short reason>
Otherwise reply with the rewritten sentence only.`;

export const SAME_SYSTEM = `Do the two sentences claim the same thing? Differences in wording are fine; a lost, added or changed fact is not.
Reply with JSON only: {"same":true|false,"why":"short reason"}`;

export interface PlainResult {
	term: string;
	original: string;
	/** Empty when the sentence could not be rewritten without losing meaning. */
	rewrite: string;
	/** Did a second check agree the meaning is kept? undefined when there was no rewrite. */
	same?: boolean;
	note: string;
}

export async function plainSentence(complete: Complete, plain: string, term: string, sentence: string, signal?: AbortSignal): Promise<PlainResult> {
	const raw = (await complete(PLAIN_SYSTEM, `Term to remove: ${term}\n\nContext:\n"""\n${plain.slice(0, 3000)}\n"""\n\nSentence to rewrite:\n${sentence}`, signal)).trim().replace(/^["“]|["”]$/g, "");
	if (!raw || /^CANNOT\b/i.test(raw)) return { term, original: sentence, rewrite: "", note: raw.replace(/^CANNOT:?\s*/i, "") || "no rewrite" };
	let same = true;
	let note = "";
	try {
		const j = JSON.parse(((await complete(SAME_SYSTEM, `A: ${sentence}\nB: ${raw}`, signal)).match(/\{[\s\S]*\}/) ?? [""])[0]);
		same = j?.same !== false;
		note = String(j?.why ?? "").slice(0, 200);
	} catch {
		same = false;
		note = "meaning check unreadable";
	}
	return { term, original: sentence, rewrite: raw, same, note };
}

export function wantsHighlight(instruction: string): boolean {
	return /highlight|tô\s*(màu|sáng)|đánh dấu|bôi\s*(màu|sáng)|từ khoá|từ khóa|keyword/i.test(instruction);
}
