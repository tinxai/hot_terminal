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

/** A picture from a tool result (a screenshot the agent took, an image it read). */
export interface ImageData {
	data: string; // base64
	mime: string;
	/** Set on the copy sent to the model, so its pixel coordinates can be turned back into fractions. */
	width?: number;
	height?: number;
}

/** A region of a step's image that the model says backs the claim. Stored as 0-1000 fractions of the picture, from the top-left. */
export interface Box {
	step: number; // 1-based, as numbered in the prompt
	rect: [number, number, number, number]; // x1, y1, x2, y2
	note: string;
}

/** The picture with the box drawn on it, saved to disk. */
export interface Shot {
	path: string;
	note: string;
	/** The part of the picture around the box, for terminals that can only draw it as text. */
	crop?: string;
	/** The box inside the crop, 0-1000. */
	cropBox?: [number, number, number, number];
}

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
	boxes?: Box[];
	shots?: Shot[];
}

/** One tool call of the agent, with a short form of its output. */
export interface Step {
	kind: "run" | "edit" | "read" | "search" | "other";
	tool: string;
	summary: string;
	output: string;
	failed: boolean;
	image?: ImageData;
}

/** Any model call: the adapter decides which model and how it is authenticated. */
export type Complete = (system: string, user: string, signal?: AbortSignal, images?: ImageData[]) => Promise<string>;

/** Where a tagged passage came from, shown on the card so a wrong session is noticed. */
export interface Source {
	agent: Agent;
	cwd: string;
	id: string;
	snippet: string;
	/** Shown instead of "agent · folder", e.g. when several sessions were read at once. */
	label?: string;
}
