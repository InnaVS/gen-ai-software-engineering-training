# 🧠 Memory Plugin Setup: claude-mem

This document covers Task 7: the memory plugin used, how it was installed, what it stores for this project, how it was used across sessions, and how a teammate can reproduce it.

## Plugin

| | |
|---|---|
| Plugin | [claude-mem](https://github.com/thedotmack/claude-mem) by thedotmack |
| Version | 17.2.4 |
| What it does | Hooks into Claude Code sessions, stores observations and session summaries in a local SQLite database (with a Chroma vector index), and injects relevant context into new sessions. It also provides a `mem-search` skill and MCP search tools. |
| Where data lives | `~/.claude-mem/` on the local machine. This is outside the repository, so nothing is committed automatically. |
| Viewer | Local web UI at http://localhost:37704/viewer |

## Installation

Requirements:

- **Node.js 22+** to run the installer. The installer fails on Node 20.11 with `SyntaxError: ... does not provide an export named 'styleText'`. You do not have to change your default Node: running the install with a newer Node on `PATH` (for example via nvm) is enough.
- **Bun**, the runtime for the background worker. Install it once, globally: `curl -fsSL https://bun.sh/install | bash`. Without Bun, the plugin installs but nothing is recorded.

Steps:

```bash
# 1. Install Bun (global, one-time)
curl -fsSL https://bun.sh/install | bash

# 2. Install claude-mem with Node 22+ on PATH (example using nvm)
nvm install 22
nvm exec 22 npx claude-mem install

# 3. Restart Claude Code (CLI or VS Code extension)
```

Alternative from inside the **terminal** version of Claude Code: `/plugin marketplace add thedotmack/claude-mem`, then `/plugin install claude-mem`. The VS Code panel has no `/plugin` command.

To check that it is active:

- `curl http://localhost:37704/api/health` should return `200`.
- Open http://localhost:37704/viewer. The **Memory timeline** lists entries for the project.

![claude-mem viewer running](screenshots/memory_plugin_active.png)

## What was stored

Six durable entries were saved for project `gen-ai-software-engineering-training`. They were written through the worker's documented `POST /api/memory/save` endpoint, which is the same path the plugin's `save_memory` tool uses. Each entry holds stable facts that are worth recalling in later sessions, not chat history.

| # | Title | Contents |
|---|-------|----------|
| 3 | HW2 tech stack and layout | Express 5 + React 19/Vite 6, ports, `/api` proxy, branch name |
| 4 | HW2 ticket model and validation rules | Fields, enums, length limits, defaults, `resolved_at` rules, error shape |
| 5 | HW2 API endpoint map | Every endpoint, import summary shape, status codes |
| 6 | HW2 classification heuristics | Keyword matching, negation, phrase masking, priority order, confidence formulas, override + log |
| 7 | HW2 pitfalls and decisions | Vite/Node version, empty XML root, JSON normalisation, Bun requirement, design choice |
| 8 | HW2 how to run and test | Run commands, test counts per suite, coverage, sample generation |

The plugin also captured two entries of its own during installation (#1 and #2: the Node 20 install failure and the successful reinstall with Node 22).

The full text of the six entries is exported in [memory-export.json](memory-export.json). The export was sanitised: it contains no absolute paths, secrets or personal data.

![Memory entries in the claude-mem viewer](screenshots/memory_entries.png)

## Recall in a new session

A fresh Claude Code session was started in this repository with no project context pasted in. The prompt was:

> Using your memory, how are tickets auto-classified in homework 2, and how do I run the tests?

Claude answered from claude-mem ("Here's what memory has on homework 2…"). The answer covered:

- whole-word keyword matching
- negation handling ("not urgent", "no security issue")
- longer phrases matched first
- the urgent → high → low → medium priority order with example keywords
- the exact confidence formulas
- manual-override tracking and the decision log
- how to run the tests (below the visible part of the screenshot)

None of this had been given to the session; it all came from the stored entries.

![Recall in a new session](screenshots/memory_recall.png)

## Reproducing it as a teammate

Memory is per-machine, so a teammate starts with an empty store. To get the same context:

1. Install Bun and claude-mem as described above, then restart Claude Code.
2. Load the shared entries from `memory-export.json` into your local worker:
   ```bash
   cd homework-2/docs
   node -e '
     const { project, entries } = require("./memory-export.json");
     (async () => {
       for (const { title, text } of entries) {
         const r = await fetch("http://localhost:37704/api/memory/save", {
           method: "POST",
           headers: { "content-type": "application/json" },
           body: JSON.stringify({ title, text, project }),
         });
         console.log(r.status, title);
       }
     })();'
   ```
3. Open a new Claude Code session in the repository and ask about the project. The entries also appear in the viewer at http://localhost:37704/viewer.

## What not to commit

- Do not commit `~/.claude-mem/` itself. The database also holds raw prompts, file paths and session transcripts from every project on the machine.
- Do not commit `settings.json` from that folder, because it may contain API keys.
- Share only curated, reviewed exports like `memory-export.json`. Before committing one, check it for absolute paths, emails and tokens.
