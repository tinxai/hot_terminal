/**
 * Actions: each is "build a prompt, call a model, parse the result".
 * Adding another action (rewrite, translate...) means adding an entry here; adapters stay thin.
 */
import type { Complete, Kind, Msg, Tag } from "./types.ts";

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

// ---------- tag ----------

export const TAG_SYSTEM = `You label the paragraphs of an AI coding assistant's answer so a human can skim it.
The input paragraphs are numbered like [1], [2].
Tag only paragraphs that carry the answer; skip headings, greetings, filler and anything trivial. Tag at most 8 paragraphs.
Prefer a specific kind over "info"; use "info" only for background that fits nothing else.
Reply with JSON only:
{"tags":[{"p":1,"kind":"steps|result|conclusion|problem|decision|info","label":"max 4 words","why":"one short sentence: what this paragraph is for and why it matters; define any jargon"}]}
Write label and why in the same language as the paragraph.
kinds: steps = how-to or list of actions; result = a measured or observed outcome; conclusion = final answer or recommendation;
problem = error, risk, caveat or unknown; decision = a choice the user must make; info = background.`;

export function parseTags(raw: string, paragraphs: string[]): Tag[] {
	const m = raw.match(/\{[\s\S]*\}/);
	if (!m) return [];
	let obj: any;
	try {
		obj = JSON.parse(m[0]);
	} catch {
		return [];
	}
	const rows: { p: number; tag: Tag }[] = [];
	for (const t of Array.isArray(obj?.tags) ? obj.tags : []) {
		const p = Number(t?.p);
		if (!Number.isInteger(p) || p < 1 || p > paragraphs.length) continue;
		const kind: Kind = KIND_LIST.includes(t.kind) ? t.kind : "info";
		rows.push({
			p,
			tag: { kind, label: String(t.label ?? "").slice(0, 40), why: String(t.why ?? "").slice(0, 300), preview: preview(paragraphs[p - 1]!) },
		});
	}
	return rows.sort((a, b) => a.p - b.p).map((r) => r.tag);
}

/** Tag a passage. Returns [] when it is too short to be worth tagging. */
export async function tagText(complete: Complete, text: string, signal?: AbortSignal): Promise<Tag[]> {
	const paragraphs = splitParagraphs(text);
	if (paragraphs.length < 2) return [];
	const numbered = paragraphs.map((p, i) => `[${i + 1}] ${p}`).join("\n\n");
	const raw = await complete(TAG_SYSTEM, numbered.slice(0, 12000), signal);
	return parseTags(raw, paragraphs);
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
- summarize: at most three short sentences, conclusion first.`;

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

export async function runFreeform(complete: Complete, msgs: Msg[], instruction: string, signal?: AbortSignal): Promise<string> {
	const user = `Transcript:\n"""\n${transcriptContext(msgs)}\n"""\n\nInstruction: ${instruction}`;
	return (await complete(FREEFORM_SYSTEM, user, signal)).trim();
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

/** Highlighting works on plain text, so markdown markers do not get in the way of matching. */
export function toPlain(text: string): string {
	return text.replace(/\*\*|__|`/g, "").replace(/^#{1,6}\s+/gm, "");
}

export function parseHighlight(raw: string, plain: string): HlGroup[] {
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
		out.push({ label: String(g.label ?? "").slice(0, 30), meaning: String(g.meaning ?? "").slice(0, 160), terms });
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
			for (let i = lower.indexOf(t); i >= 0; i = lower.indexOf(t, i + t.length)) cands.push({ start: i, end: i + t.length, group: gi });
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

export async function highlightText(complete: Complete, text: string, instruction: string, signal?: AbortSignal): Promise<Highlighted> {
	const plain = toPlain(text);
	const raw = await complete(HIGHLIGHT_SYSTEM, `Highlight: ${instruction}\n\nPassage:\n"""\n${plain.slice(0, 12000)}\n"""`, signal);
	const groups = parseHighlight(raw, plain);
	return { plain, groups, spans: spansFor(plain, groups) };
}

export function wantsHighlight(instruction: string): boolean {
	return /highlight|tô\s*(màu|sáng)|đánh dấu|bôi\s*(màu|sáng)|từ khoá|từ khóa|keyword/i.test(instruction);
}
