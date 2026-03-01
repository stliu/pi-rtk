# pi-rtk

[pi](https://github.com/badlogic/pi) extension for [rtk (Rust Token Killer)](https://github.com/rtk-ai/rtk) — transparently rewrites bash commands to use rtk for 60-90% token savings.

This is the pi equivalent of rtk's Claude Code hook (`rtk-rewrite.sh`).

## What it does

1. **Transparent command rewriting** — Overrides the `bash` tool with a `spawnHook` that rewrites commands like `git status` → `rtk git status` before execution. The LLM never sees the rewrite. Zero extra token overhead.

2. **System prompt hints** — Injects a minimal note about rtk-only commands (`rtk smart`, `rtk json`, `rtk summary`, etc.) so the LLM knows they exist.

3. **Commands**
   - `/rtk-gain [args]` — Show rtk token savings analytics (wraps `rtk gain`)
   - `/rtk-toggle` — Enable/disable command rewriting
   - `/rtk-stats` — Show session rewrite statistics

4. **Status footer** — Shows rtk state (`rtk: on (N rewrites)`) in the TUI footer.

## Supported rewrites

All rewrite rules are ported from rtk's official Claude Code hook:

| Category | Commands |
|----------|----------|
| **Git** | status, diff, log, add, commit, push, pull, branch, fetch, stash, show |
| **GitHub CLI** | gh pr, gh issue, gh run, gh api, gh release |
| **Cargo** | test, build, clippy, check, install, nextest, fmt |
| **Files** | cat→read, grep/rg, ls, tree, find, diff, head→read |
| **JS/TS** | vitest, tsc, eslint, prettier, playwright, prisma, npm test/run |
| **pnpm** | list, outdated, test, lint, tsc |
| **Containers** | docker (ps, images, logs, compose, run, build, exec), kubectl |
| **Network** | curl, wget |
| **Python** | pytest, ruff, pip, uv pip, mypy |
| **Go** | go test, go build, go vet, golangci-lint |

## Prerequisites

- [rtk](https://github.com/rtk-ai/rtk) must be installed and on PATH
- Verify: `rtk --version` and `rtk gain`

## Installation

### Quick test

```bash
pi -e ./pi-rtk/
```

### Project-local

```bash
cp -r pi-rtk/ <your-project>/.pi/extensions/rtk/
```

### Global (all projects)

```bash
cp -r pi-rtk/ ~/.pi/agent/extensions/rtk/
```

## How it works

The extension overrides pi's built-in `bash` tool using `createBashTool` with a `spawnHook`. The hook intercepts every bash command before execution and:

1. Checks if the command already uses `rtk` (skip)
2. Strips leading env var assignments for matching (e.g., `CI=1 cargo test`)
3. Matches against rewrite rules ported from `rtk-rewrite.sh`
4. Rewrites the command if a rule matches

The rewrite is completely transparent to the LLM — it sends `git status` and gets back rtk's compact output, saving tokens without any prompt overhead.
