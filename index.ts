/**
 * pi-rtk — rtk (Rust Token Killer) extension for pi
 *
 * Transparently rewrites bash commands to use rtk for 60-90% token savings.
 * Equivalent to rtk's Claude Code hook (rtk-rewrite.sh) but for pi.
 *
 * Features:
 * - Transparent command rewriting via spawnHook (zero extra tokens)
 * - System prompt hint about rtk-only commands (rtk smart, rtk json, etc.)
 * - /rtk-gain command to view token savings in-TUI
 * - /rtk-toggle command to enable/disable rewriting
 * - Status footer showing rtk state
 *
 * Usage:
 *   # Project-local
 *   cp -r pi-rtk/ .pi/extensions/rtk/
 *
 *   # Global
 *   cp -r pi-rtk/ ~/.pi/agent/extensions/rtk/
 *
 *   # Quick test
 *   pi -e ./pi-rtk/
 */

import { execFileSync } from "node:child_process";
import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { createBashTool } from "@mariozechner/pi-coding-agent";
import { rewriteCommand, type RewriteResult } from "./rewrite.js";

/** Detect rtk synchronously at load time so it's ready before any events fire. */
function detectRtk(): { available: boolean; version: string } {
	try {
		const out = execFileSync("rtk", ["--version"], {
			timeout: 3000,
			encoding: "utf-8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		if (out.includes("rtk")) {
			return { available: true, version: out };
		}
	} catch {
		// not installed or not on PATH
	}
	return { available: false, version: "" };
}

const RTK_SYSTEM_PROMPT = `
## rtk (Rust Token Killer)

rtk is installed and active. All common CLI commands (git, grep, ls, cat, cargo, npm, etc.)
are automatically rewritten to use rtk for token-optimized output. You do NOT need to add
the rtk prefix yourself — it happens transparently.

Additionally, these rtk-only commands are available and useful:
- \`rtk smart <file>\` — 2-line heuristic code summary
- \`rtk json <file>\` — JSON structure without values
- \`rtk summary <command>\` — heuristic summary of long command output
- \`rtk deps\` — dependency summary
- \`rtk env -f <pattern>\` — filtered environment variables
- \`rtk log <file>\` — deduplicated log parsing
- \`rtk gain\` — show token savings analytics
`.trim();

export default function (pi: ExtensionAPI) {
	let enabled = true;
	let rewriteCount = 0;
	let lastRewrite: RewriteResult | null = null;
	const cwd = process.cwd();

	// Detect rtk synchronously at load time
	const rtk = detectRtk();
	const rtkAvailable = rtk.available;
	const rtkVersion = rtk.version;

	// --- Override bash tool with spawnHook for command rewriting ---
	const bashTool = createBashTool(cwd, {
		spawnHook: ({ command, cwd, env }) => {
			if (!enabled || !rtkAvailable) {
				return { command, cwd, env };
			}

			const result = rewriteCommand(command);
			if (result) {
				rewriteCount++;
				lastRewrite = result;
				return { command: result.rewritten, cwd, env };
			}

			return { command, cwd, env };
		},
	});

	pi.registerTool({
		...bashTool,
		execute: async (id, params, signal, onUpdate, _ctx) => {
			return bashTool.execute(id, params, signal, onUpdate);
		},
	});

	// --- System prompt injection ---
	pi.on("before_agent_start", async (_event, _ctx) => {
		if (!enabled || !rtkAvailable) return;
		return {
			systemPrompt: _event.systemPrompt + "\n\n" + RTK_SYSTEM_PROMPT,
		};
	});

	// --- Status footer ---
	pi.on("session_start", async (_event, ctx) => {
		if (!ctx.hasUI) return;
		updateStatus(ctx);
	});

	function updateStatus(ctx: { ui: { setStatus: (id: string, msg: string | undefined) => void } }) {
		if (!rtkAvailable) {
			ctx.ui.setStatus("rtk", "rtk: not found");
			return;
		}
		if (enabled) {
			const countLabel = rewriteCount > 0 ? ` (${rewriteCount} rewrites)` : "";
			ctx.ui.setStatus("rtk", `rtk: on${countLabel}`);
		} else {
			ctx.ui.setStatus("rtk", "rtk: off");
		}
	}

	// Update status after each tool execution to reflect rewrite count
	pi.on("tool_execution_end", async (_event, ctx) => {
		if (!ctx.hasUI) return;
		if (_event.toolName === "bash") {
			updateStatus(ctx);
		}
	});

	// --- /rtk-gain command ---
	pi.registerCommand("rtk-gain", {
		description: "Show rtk token savings analytics",
		handler: async (args, ctx) => {
			if (!rtkAvailable) {
				ctx.ui.notify("rtk is not installed. Install from https://github.com/rtk-ai/rtk", "error");
				return;
			}

			const gainArgs = args ? args.trim().split(/\s+/) : [];
			const result = await pi.exec("rtk", ["gain", ...gainArgs], { timeout: 10000 });

			if (result.code !== 0) {
				ctx.ui.notify(`rtk gain failed: ${result.stderr || result.stdout}`, "error");
				return;
			}

			ctx.ui.notify(result.stdout.trim(), "info");
		},
	});

	// --- /rtk-toggle command ---
	pi.registerCommand("rtk-toggle", {
		description: "Toggle rtk command rewriting on/off",
		handler: async (_args, ctx) => {
			enabled = !enabled;
			updateStatus(ctx);
			ctx.ui.notify(`rtk command rewriting: ${enabled ? "enabled" : "disabled"}`, "info");
		},
	});

	// --- /rtk-stats command ---
	pi.registerCommand("rtk-stats", {
		description: "Show rtk rewrite statistics for this session",
		handler: async (_args, ctx) => {
			let msg = `rtk rewrite stats:\n`;
			msg += `  Rewrites this session: ${rewriteCount}\n`;
			msg += `  Status: ${enabled ? "enabled" : "disabled"}\n`;
			msg += `  rtk: ${rtkAvailable ? rtkVersion : "not found"}`;
			if (lastRewrite) {
				msg += `\n  Last rewrite: ${lastRewrite.original} → ${lastRewrite.rewritten} (${lastRewrite.rule})`;
			}
			ctx.ui.notify(msg, "info");
		},
	});
}
