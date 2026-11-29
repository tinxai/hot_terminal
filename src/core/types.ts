/** Agent-agnostic types. Nothing in src/core may import from an adapter or from Pi. */

export type Agent = "claude" | "codex" | "pi";

export interface Session {
	agent: Agent;
	id: string;
	path: string;
	cwd: string;
	mtimeMs: number;
}

export interface Msg {
	role: "user" | "assistant";
	text: string;
	ts?: string;
}

export type Kind = "steps" | "result" | "conclusion" | "problem" | "decision" | "info";

export interface Tag {
	kind: Kind;
	label: string;
	why: string;
	/** Start of the tagged paragraph, so a reader can find it on screen. */
	preview: string;
	/** What the agent actually ran that backs this paragraph (derived by code from the transcript). */
	evidence?: string[];
	/** Something the paragraph claims that no step in the transcript shows. */
	missing?: string;
}

/** One tool call of the agent, with a short form of its output. */
export interface Step {
	kind: "run" | "edit" | "read" | "search" | "other";
	tool: string;
	summary: string;
	output: string;
	failed: boolean;
}

/** Any model call: the adapter decides which model and how it is authenticated. */
export type Complete = (system: string, user: string, signal?: AbortSignal) => Promise<string>;

/** Where a tagged passage came from, shown on the card so a wrong session is noticed. */
export interface Source {
	agent: Agent;
	cwd: string;
	id: string;
	snippet: string;
	/** Shown instead of "agent · folder", e.g. when several sessions were read at once. */
	label?: string;
}
