/**
 * Command rewriting logic for rtk.
 *
 * Ported from rtk's Claude Code hook (hooks/rtk-rewrite.sh).
 * Matches commands against known patterns and rewrites them
 * to use the rtk prefix for token-optimized output.
 */

export interface RewriteResult {
	rewritten: string;
	original: string;
	rule: string;
}

interface RewriteRule {
	/** Regex to match against the command body (after env prefix stripping) */
	pattern: RegExp;
	/** Rewrite function applied to the command body */
	rewrite: (cmd: string) => string;
	/** Human-readable rule name for logging */
	name: string;
}

/** Helper: simple prefix rewrite (e.g. `git status …` → `rtk git status …`) */
function prefix(pattern: RegExp, from: RegExp, to: string, name: string): RewriteRule {
	return { pattern, rewrite: (cmd) => cmd.replace(from, to), name };
}

// ---------------------------------------------------------------------------
// Rewrite rules – order matters (first match wins)
// ---------------------------------------------------------------------------
const RULES: RewriteRule[] = [
	// --- Git ---
	prefix(/^git\s+status(\s|$)/, /^git\s+status/, "rtk git status", "git status"),
	prefix(/^git\s+diff(\s|$)/, /^git\s+diff/, "rtk git diff", "git diff"),
	prefix(/^git\s+log(\s|$)/, /^git\s+log/, "rtk git log", "git log"),
	prefix(/^git\s+add(\s|$)/, /^git\s+add/, "rtk git add", "git add"),
	prefix(/^git\s+commit(\s|$)/, /^git\s+commit/, "rtk git commit", "git commit"),
	prefix(/^git\s+push(\s|$)/, /^git\s+push/, "rtk git push", "git push"),
	prefix(/^git\s+pull(\s|$)/, /^git\s+pull/, "rtk git pull", "git pull"),
	prefix(/^git\s+branch(\s|$)/, /^git\s+branch/, "rtk git branch", "git branch"),
	prefix(/^git\s+fetch(\s|$)/, /^git\s+fetch/, "rtk git fetch", "git fetch"),
	prefix(/^git\s+stash(\s|$)/, /^git\s+stash/, "rtk git stash", "git stash"),
	prefix(/^git\s+show(\s|$)/, /^git\s+show/, "rtk git show", "git show"),

	// --- GitHub CLI (gh pr|issue|run|api|release) ---
	prefix(/^gh\s+(pr|issue|run|api|release)(\s|$)/, /^gh\s/, "rtk gh ", "gh"),

	// --- Cargo ---
	prefix(/^cargo\s+test(\s|$)/, /^cargo\s+test/, "rtk cargo test", "cargo test"),
	prefix(/^cargo\s+build(\s|$)/, /^cargo\s+build/, "rtk cargo build", "cargo build"),
	prefix(/^cargo\s+clippy(\s|$)/, /^cargo\s+clippy/, "rtk cargo clippy", "cargo clippy"),
	prefix(/^cargo\s+check(\s|$)/, /^cargo\s+check/, "rtk cargo check", "cargo check"),
	prefix(/^cargo\s+install(\s|$)/, /^cargo\s+install/, "rtk cargo install", "cargo install"),
	prefix(/^cargo\s+nextest(\s|$)/, /^cargo\s+nextest/, "rtk cargo nextest", "cargo nextest"),
	prefix(/^cargo\s+fmt(\s|$)/, /^cargo\s+fmt/, "rtk cargo fmt", "cargo fmt"),

	// --- File operations ---
	prefix(/^cat\s+/, /^cat\s/, "rtk read ", "cat → rtk read"),
	prefix(/^(rg|grep)\s+/, /^(rg|grep)\s/, "rtk grep ", "grep/rg → rtk grep"),
	prefix(/^ls(\s|$)/, /^ls/, "rtk ls", "ls"),
	prefix(/^tree(\s|$)/, /^tree/, "rtk tree", "tree"),
	prefix(/^find\s+/, /^find\s/, "rtk find ", "find"),
	prefix(/^diff\s+/, /^diff\s/, "rtk diff ", "diff"),

	// head -N file → rtk read file --max-lines N
	{
		pattern: /^head\s+-(\d+)\s+/,
		rewrite: (cmd) => {
			const m = cmd.match(/^head\s+-(\d+)\s+(.+)$/);
			return m ? `rtk read ${m[2]} --max-lines ${m[1]}` : cmd;
		},
		name: "head -N → rtk read --max-lines",
	},
	{
		pattern: /^head\s+--lines=(\d+)\s+/,
		rewrite: (cmd) => {
			const m = cmd.match(/^head\s+--lines=(\d+)\s+(.+)$/);
			return m ? `rtk read ${m[2]} --max-lines ${m[1]}` : cmd;
		},
		name: "head --lines=N → rtk read --max-lines",
	},

	// --- JS/TS tooling ---
	{
		pattern: /^(pnpm\s+)?(npx\s+)?vitest(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(pnpm\s+)?(npx\s+)?vitest(\s+run)?/, "rtk vitest run"),
		name: "vitest → rtk vitest run",
	},
	{
		pattern: /^pnpm\s+test(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^pnpm\s+test/, "rtk vitest run"),
		name: "pnpm test → rtk vitest run",
	},
	prefix(/^npm\s+test(\s|$)/, /^npm\s+test/, "rtk npm test", "npm test"),
	prefix(/^npm\s+run\s+/, /^npm\s+run\s/, "rtk npm ", "npm run"),
	{
		pattern: /^(npx\s+)?vue-tsc(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(npx\s+)?vue-tsc/, "rtk tsc"),
		name: "vue-tsc → rtk tsc",
	},
	prefix(/^pnpm\s+tsc(\s|$)/, /^pnpm\s+tsc/, "rtk tsc", "pnpm tsc → rtk tsc"),
	{
		pattern: /^(npx\s+)?tsc(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(npx\s+)?tsc/, "rtk tsc"),
		name: "tsc → rtk tsc",
	},
	prefix(/^pnpm\s+lint(\s|$)/, /^pnpm\s+lint/, "rtk lint", "pnpm lint → rtk lint"),
	{
		pattern: /^(npx\s+)?eslint(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(npx\s+)?eslint/, "rtk lint"),
		name: "eslint → rtk lint",
	},
	{
		pattern: /^(npx\s+)?prettier(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(npx\s+)?prettier/, "rtk prettier"),
		name: "prettier → rtk prettier",
	},
	{
		pattern: /^(npx\s+)?playwright(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(npx\s+)?playwright/, "rtk playwright"),
		name: "playwright → rtk playwright",
	},
	prefix(/^pnpm\s+playwright(\s|$)/, /^pnpm\s+playwright/, "rtk playwright", "pnpm playwright"),
	{
		pattern: /^(npx\s+)?prisma(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^(npx\s+)?prisma/, "rtk prisma"),
		name: "prisma → rtk prisma",
	},

	// --- Containers ---
	prefix(/^docker\s+compose(\s|$)/, /^docker\s/, "rtk docker ", "docker compose"),
	prefix(/^docker\s+(ps|images|logs|run|build|exec)(\s|$)/, /^docker\s/, "rtk docker ", "docker"),
	prefix(/^kubectl\s+(get|logs|describe|apply)(\s|$)/, /^kubectl\s/, "rtk kubectl ", "kubectl"),

	// --- Network ---
	prefix(/^curl\s+/, /^curl\s/, "rtk curl ", "curl"),
	prefix(/^wget\s+/, /^wget\s/, "rtk wget ", "wget"),

	// --- pnpm package management ---
	prefix(/^pnpm\s+(list|ls|outdated)(\s|$)/, /^pnpm\s/, "rtk pnpm ", "pnpm list/outdated"),

	// --- Python ---
	prefix(/^pytest(\s|$)/, /^pytest/, "rtk pytest", "pytest"),
	{
		pattern: /^python\s+-m\s+pytest(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^python\s+-m\s+pytest/, "rtk pytest"),
		name: "python -m pytest → rtk pytest",
	},
	prefix(/^ruff\s+(check|format)(\s|$)/, /^ruff\s/, "rtk ruff ", "ruff"),
	prefix(/^pip\s+(list|outdated|install|show)(\s|$)/, /^pip\s/, "rtk pip ", "pip"),
	{
		pattern: /^uv\s+pip\s+(list|outdated|install|show)(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^uv\s+pip\s/, "rtk pip "),
		name: "uv pip → rtk pip",
	},
	prefix(/^mypy(\s|$)/, /^mypy/, "rtk mypy", "mypy"),
	{
		pattern: /^python\s+-m\s+mypy(\s|$)/,
		rewrite: (cmd) => cmd.replace(/^python\s+-m\s+mypy/, "rtk mypy"),
		name: "python -m mypy → rtk mypy",
	},

	// --- Go ---
	prefix(/^go\s+test(\s|$)/, /^go\s+test/, "rtk go test", "go test"),
	prefix(/^go\s+build(\s|$)/, /^go\s+build/, "rtk go build", "go build"),
	prefix(/^go\s+vet(\s|$)/, /^go\s+vet/, "rtk go vet", "go vet"),
	prefix(/^golangci-lint(\s|$)/, /^golangci-lint/, "rtk golangci-lint", "golangci-lint"),
];

/**
 * Try to rewrite a command to use rtk.
 * Returns null if no rewrite applies.
 */
export function rewriteCommand(cmd: string): RewriteResult | null {
	const trimmed = cmd.trimStart();

	// Skip if already using rtk
	if (/^rtk\s/.test(trimmed) || /\/rtk\s/.test(trimmed)) return null;

	// Skip heredocs
	if (trimmed.includes("<<")) return null;

	// Strip leading env var assignments for pattern matching
	// e.g. "TEST_SESSION_ID=2 npx playwright test" → match against "npx playwright test"
	const envPrefixMatch = trimmed.match(/^((?:[A-Za-z_][A-Za-z0-9_]*=[^\s]*\s+)+)/);
	const envPrefix = envPrefixMatch ? envPrefixMatch[1] : "";
	const cmdBody = envPrefix ? trimmed.slice(envPrefix.length) : trimmed;

	for (const rule of RULES) {
		if (rule.pattern.test(cmdBody)) {
			const rewrittenBody = rule.rewrite(cmdBody);
			// Only return if the rewrite actually changed something
			if (rewrittenBody !== cmdBody) {
				return {
					rewritten: envPrefix + rewrittenBody,
					original: trimmed,
					rule: rule.name,
				};
			}
		}
	}

	return null;
}
