/** Model calls for the web page: the Claude Code CLI the user is already signed in to. No tools, nothing saved as a session. */
import { spawn } from "node:child_process";
import * as os from "node:os";
import type { Complete } from "../../core/types.ts";

const TIMEOUT_MS = 120_000;

export function claudeArgs(model: string, system: string): string[] {
	// --tools "": the transcripts we send are untrusted text, so the model must not be able to act on them
	// --no-session-persistence: HoT's own calls must not show up in the list of chats
	return ["-p", "--model", model, "--system-prompt", system, "--tools", "", "--no-session-persistence", "--safe-mode", "--strict-mcp-config"];
}

export function claudeComplete(model = "haiku", bin = "claude"): Complete {
	return (system, user, signal) =>
		new Promise((resolve, reject) => {
			const child = spawn(bin, claudeArgs(model, system), { cwd: os.tmpdir(), signal, timeout: TIMEOUT_MS });
			let out = "";
			let err = "";
			child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
			child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
			child.on("error", (e: NodeJS.ErrnoException) => reject(e.code === "ENOENT" ? new Error("The `claude` command was not found. Install Claude Code and sign in.") : e));
			child.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error((err || out).trim().slice(0, 300) || `claude stopped (${code ?? "timeout"})`))));
			child.stdin.on("error", () => {});
			child.stdin.end(user);
		});
}
