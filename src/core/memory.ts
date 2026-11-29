/**
 * What taki remembers between requests: which color each idea got in a session (so "cache" stays orange),
 * and which jargon terms were already explained (so they are not explained twice).
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { HlGroup } from "./actions.ts";

export interface Concept {
	label: string;
	meaning: string;
	color: number;
}
export interface Memory {
	colors: Record<string, Concept[]>;
	glossary: string[];
}

export const MEMORY_FILE = path.join(os.homedir(), ".taki", "memory.json");
const COLORS = 6;
const MAX_CONCEPTS = 12;
const MAX_TERMS = 300;

const norm = (s: string) => s.trim().toLowerCase();

export function loadMemory(file = MEMORY_FILE): Memory {
	try {
		const o = JSON.parse(fs.readFileSync(file, "utf8"));
		return { colors: o?.colors && typeof o.colors === "object" ? o.colors : {}, glossary: Array.isArray(o?.glossary) ? o.glossary.map(String) : [] };
	} catch {
		return { colors: {}, glossary: [] };
	}
}

export function saveMemory(m: Memory, file = MEMORY_FILE) {
	try {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, JSON.stringify(m));
	} catch {}
}

export function conceptsOf(m: Memory, sessionId: string): Concept[] {
	return m.colors[sessionId] ?? [];
}

/**
 * Give each group a color. A group whose label was seen before in this session keeps its old color;
 * new ones take colors that are free in this result, preferring colors no remembered idea owns.
 */
export function assignColors(m: Memory, sessionId: string, groups: HlGroup[]): void {
	const known = conceptsOf(m, sessionId);
	const used = new Set<number>();
	for (const g of groups) {
		const k = known.find((c) => norm(c.label) === norm(g.label));
		if (k && !used.has(k.color)) {
			g.color = k.color;
			used.add(k.color);
		}
	}
	const owned = new Set(known.map((c) => c.color));
	for (const g of groups) {
		if (g.color !== undefined) continue;
		const free = [...Array(COLORS).keys()].filter((c) => !used.has(c));
		const c = free.find((x) => !owned.has(x)) ?? free[0] ?? 0;
		g.color = c;
		used.add(c);
	}
	const mine = new Set(groups.map((g) => norm(g.label)));
	const claimed = new Set(groups.map((g) => g.color!));
	const keep = known.filter((c) => !mine.has(norm(c.label)) && !claimed.has(c.color));
	const next = [...keep, ...groups.map((g) => ({ label: g.label, meaning: g.meaning, color: g.color! }))];
	m.colors[sessionId] = next.slice(-MAX_CONCEPTS);
}

export function addTerms(m: Memory, terms: string[]): void {
	for (const t of terms.map(norm).filter((x) => x.length >= 2 && x.length <= 60)) {
		m.glossary = m.glossary.filter((x) => x !== t);
		m.glossary.push(t);
	}
	m.glossary = m.glossary.slice(-MAX_TERMS);
}

/** "all" clears everything; otherwise removes one term. Returns how many were removed. */
export function forgetTerm(m: Memory, term: string): number {
	const before = m.glossary.length;
	m.glossary = norm(term) === "all" ? [] : m.glossary.filter((x) => x !== norm(term));
	return before - m.glossary.length;
}
