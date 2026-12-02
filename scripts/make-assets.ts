/**
 * Generates the README illustrations in assets/ by rendering the real card renderers
 * (src/adapters/pi/render.ts) with sample data and turning the ANSI output into SVG.
 * Run: npx tsx scripts/make-assets.ts
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { spansFor, toPlain } from "../src/core/actions.ts";
import { highlightCard, KINDS, tagCard } from "../src/adapters/pi/render.ts";
import { render, svgFromLines, theme } from "./lib.ts";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
fs.mkdirSync(OUT, { recursive: true });

// ---------- 1) paragraph tags ----------

const tags = tagCard(
	{
		source: { agent: "claude", cwd: "/work/my-app", id: "x", snippet: "Prompt caching reuses the unchanged start of a prompt, so…" },
		tags: [
			{ kind: "conclusion", label: "Answer", why: "Caching only helps when the start of the prompt stays identical.", preview: "Prompt caching reuses the unchanged start of a prompt…" },
			{ kind: "steps", label: "How to apply", why: "Put stable parts first and changing parts last; 'prefix' means that shared start.", preview: "Put the system prompt and tool list first, the user turn last…" },
			{ kind: "problem", label: "Watch out", why: "A single changed token early in the prompt breaks the whole cache hit.", preview: "Timestamps near the top will invalidate the cache every call…" },
			{ kind: "decision", label: "Your call", why: "Longer cache lifetime saves money but can serve stale context.", preview: "Choose between a 5 minute and a 1 hour cache lifetime…" },
		],
	},
	theme,
);
fs.writeFileSync(path.join(OUT, "tags.svg"), svgFromLines(render(tags, 92), { cols: 92, title: "taki · paragraph tags" }));

// ---------- 2) highlight: same color = same idea ----------

const passage =
	"Prompt caching saves money. The cache stores the static prefix of your prompt, so the model does not re-read it. " +
	"Keep the prefix stable: system prompt first, user turn last. Any change inside the prefix is a cache miss, " +
	"and a cache miss is billed at the full input price. Check the cache hit rate to see if it works.";
const plain = toPlain(passage);
const groups = [
	{ label: "Cache", meaning: "the saved copy of the prompt start", terms: ["Prompt caching", "cache", "cache hit rate"] },
	{ label: "Prefix", meaning: "the unchanged beginning of the prompt", terms: ["static prefix", "prefix", "system prompt"] },
	{ label: "Cost", meaning: "what you pay for input tokens", terms: ["saves money", "full input price"] },
	{ label: "Miss", meaning: "the cache could not be reused", terms: ["cache miss", "Any change"] },
];
const hl = highlightCard(
	{ instruction: "highlight the keywords, same color for phrases that mean the same", source: { agent: "claude", cwd: "/work/my-app", id: "x", snippet: "" }, plain, groups, spans: spansFor(plain, groups) },
	theme,
);
fs.writeFileSync(path.join(OUT, "highlight.svg"), svgFromLines(render(hl, 92), { cols: 92, title: "taki · highlight" }));

// ---------- 2c) evidence under a tag ----------

const ev = tagCard(
	{
		source: { agent: "claude", cwd: "/work/my-app", id: "x", snippet: "Fixed the login bug and all tests pass…" },
		tags: [
			{
				kind: "conclusion",
				label: "Fixed",
				why: "The agent says the login bug is fixed and the tests pass.",
				preview: "Fixed the login bug and all tests pass…",
				evidence: ["✎ src/auth.ts", "$ npm test → Tests: 12 passed, 0 failed"],
				missing: "that the linter was run",
			},
			{ kind: "info", label: "Side note", why: "Background only; no step needed.", preview: "The token is stored in a cookie…" },
		],
	},
	theme,
);
fs.writeFileSync(path.join(OUT, "evidence.svg"), svgFromLines(render(ev, 92), { cols: 92, title: "taki · tag with evidence" }));

console.log("wrote", fs.readdirSync(OUT).join(", "), "| kinds:", Object.keys(KINDS).join(","));
