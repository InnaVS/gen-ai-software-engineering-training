# 🎧 Homework 2: Intelligent Customer Support System

> **Student Name**: Inna Sokolenko
> **Date Submitted**: 2026-12-05
> **AI Tools Used**: Claude Code (Sonnet 5.5, with Opus 5.5 / Haiku 5.5 sub-agents for documentation), claude-mem memory plugin

---

## 📋 Project Overview

A customer support ticket system that imports tickets from **CSV, JSON and XML**, **automatically classifies** them by category and priority, and gives support agents a **web UI** to manage tickets day to day.

| Part | Stack |
|------|-------|
| REST API | Node.js 18+, Express 5, Multer, csv-parse, fast-xml-parser |
| Front-end | React 19, Vite 6, React Router 7, hand-written CSS design system |
| Tests | Jest 30 + Supertest: **56 tests, 98.9% statements / 94.8% branches / 100% lines** |
| Storage | In-memory (no database), resets on restart |

### ✨ Features

- **Ticket CRUD** with full validation: email format, string lengths, enums, field-level error details
- **Bulk import** from CSV / JSON / XML with a per-record summary (total, imported, failed + reasons); one bad row never blocks the rest
- **Graceful handling of bad files**: malformed CSV/JSON/XML, empty files, wrong root element, oversized uploads → clear `400`/`413` messages
- **Auto-classification** of category and priority with a confidence score, reasoning and matched keywords
  - runs on demand, on creation (`?auto_classify=true`) or during import
  - whole-word keyword matching with negation handling ("not urgent" does not raise priority)
  - **manual override** tracking and a **decision log** for every classification
- **Filtering** by category, priority, status, assignee, customer and free-text search
- **Web UI**: ticket list with filters, create/edit forms with client-side validation, ticket detail with classification results, drag-and-drop import, toasts, light/dark mode, responsive down to phone size

---

## 🏗️ Architecture

```mermaid
flowchart LR
    User(["Support agent"]) --> UI["React SPA<br/>(Vite, port 5173)"]
    UI -- "/api/* (proxy)" --> API["Express API<br/>(port 3000)"]
    Client(["API client / cURL"]) --> API

    subgraph Backend
        API --> Routes["routes/tickets.js"]
        Routes --> Service["ticketService"]
        Service --> Model["models/ticket.js<br/>validation"]
        Service --> Classifier["classifier.js<br/>keywords + confidence"]
        Service --> Parsers["parsers.js<br/>CSV / JSON / XML"]
        Service --> Store[("In-memory store<br/>tickets + decision log")]
    end
```

More detail (sequence diagrams, design decisions, security and performance) is in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## 🚀 Quick Start

Requires **Node.js 18+** (tested on Node 20.11). Full instructions, environment variables and troubleshooting: [HOWTORUN.md](HOWTORUN.md).

```bash
# 1. Backend API → http://localhost:3000
cd homework-2/backend
npm install
npm start

# 2. Front-end (second terminal) → http://localhost:5173
cd homework-2/frontend
npm install
npm run dev
```

Open http://localhost:5173, go to **Import**, and upload the sample files from `backend/tests/fixtures/` to load data.

---

## 🧪 Running Tests

```bash
cd homework-2/backend
npm test                 # all 56 tests
npm run test:coverage    # + coverage report (fails below 85%)
npm run test:bench       # performance benchmarks table
```

| Suite | Tests | Covers |
|-------|------:|--------|
| `test_ticket_api` | 11 | CRUD endpoints, status codes, error format |
| `test_ticket_model` | 9 | Validation rules, defaults, `resolved_at` |
| `test_import_csv` | 6 | CSV parsing, normalization, upload errors |
| `test_import_json` | 5 | JSON arrays/wrapped objects, malformed files |
| `test_import_xml` | 5 | XML parsing, nested tags/metadata, bad XML |
| `test_categorization` | 10 | Categories, priority rules, confidence, override, log |
| `test_integration` | 5 | Lifecycle, import + classify, 25+ concurrent requests, combined filters |
| `test_performance` | 5 | Throughput benchmarks |

Coverage: **98.93% statements · 94.83% branches · 100% functions · 100% lines** ([screenshot](docs/screenshots/test_coverage.png)). Details, fixtures and the manual QA checklist are in [TESTING_GUIDE.md](TESTING_GUIDE.md).

---

## 🖥️ Front-end

The UI talks only to the REST API: there is no hard-coded ticket data. The Vite dev server proxies `/api/*` to the backend, which avoids CORS issues and keeps page reloads on routes like `/tickets/:id` working.

| Screen | What you can do |
|--------|-----------------|
| **Tickets** | Summary cards (also quick filters), search, filter by category/priority/status, sort, pagination. Filters are kept in the URL, so views can be bookmarked |
| **Ticket detail** | Classification result with confidence meters, reasoning and keywords; manual-override notice; decision history; quick status change; **Auto-classify**, Edit, Delete (with confirmation) |
| **New / Edit ticket** | Inline validation matching the API rules, character counters, server errors mapped to fields, optional auto-classify on save |
| **Import** | Drag-and-drop or browse, client-side type/size checks, summary with per-record error table |

UX and accessibility: keyboard navigable, visible focus rings, labelled controls, screen-reader announcements for toasts and results, WCAG AA colour contrast (checked), `prefers-reduced-motion` support, and table-to-card layout on phones.

![Ticket list](docs/screenshots/ui.png)

**Design process:** four complete design directions (Indigo, Console, Soft, Editorial), and then seven warm colour schemes, were built as live, switchable themes and compared with screenshots. The **Soft** design with the **coral** accent was chosen.

---

## 📁 Project Structure

```
homework-2/
├── README.md               # this file (developers)
├── HOWTORUN.md             # step-by-step run guide
├── API_REFERENCE.md        # endpoints, schemas, cURL (API consumers)
├── ARCHITECTURE.md         # diagrams, decisions, trade-offs (tech leads)
├── TESTING_GUIDE.md        # test pyramid, fixtures, QA checklist (QA)
├── backend/
│   ├── src/
│   │   ├── app.js            # Express app factory (used by tests)
│   │   ├── server.js         # starts the HTTP server
│   │   ├── routes/tickets.js # HTTP layer
│   │   ├── services/
│   │   │   ├── ticketService.js  # business logic, override + decision log
│   │   │   ├── classifier.js     # auto-classification
│   │   │   └── parsers.js        # CSV / JSON / XML import
│   │   ├── models/ticket.js  # enums, validation, defaults
│   │   ├── middleware/errorHandler.js
│   │   ├── store.js          # in-memory storage
│   │   └── logger.js
│   ├── scripts/generate-sample-data.js
│   └── tests/                # 8 Jest suites + fixtures/ (sample & invalid files)
├── frontend/
│   ├── vite.config.js        # /api proxy
│   └── src/
│       ├── pages/            # TicketList, TicketDetail, TicketForm, ImportPage
│       ├── components/       # badges, toasts, dialog, fields, meters
│       ├── lib/              # api client, validation, constants, formatting
│       └── styles.css        # design tokens, light/dark themes
└── docs/
    ├── memory-setup.md       # memory plugin setup & evidence
    ├── memory-export.json    # sanitised claude-mem entries
    └── screenshots/
```

---

## 📚 Documentation

| Document | Audience | Written by |
|----------|----------|------------|
| [README.md](README.md) | Developers | Claude Sonnet 5.5 |
| [HOWTORUN.md](HOWTORUN.md) | Anyone running the project | Claude Sonnet 5.5 |
| [API_REFERENCE.md](API_REFERENCE.md) | API consumers | Claude Sonnet 5.5 sub-agent |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical leads | Claude Opus 5.5 sub-agent |
| [TESTING_GUIDE.md](TESTING_GUIDE.md) | QA engineers | Claude Haiku 5.5 sub-agent |

Each sub-agent was given the audience, the required sections and the relevant source files, and was told to read the code and check its claims against it. I then reviewed each document against the implementation.

---

## 🧠 Memory Plugin

The project used **[claude-mem](https://github.com/thedotmack/claude-mem)**, a persistent memory plugin for Claude Code, so that project context carried over between chat sessions.

- **Install:** `npx claude-mem install` with Node 22+ on `PATH` (the installer fails on Node 20.11), then restart Claude Code. In the terminal version of Claude Code, `/plugin install claude-mem` also works.
- **Requirement:** claude-mem's background worker needs the [Bun](https://bun.sh) runtime (`curl -fsSL https://bun.sh/install | bash`). Without Bun, the plugin installs but records nothing. Both version issues came up during setup.
- **Stored:** 6 durable entries: tech stack, ticket model rules, endpoint map, classification heuristics, pitfalls and decisions, and how to run the app and tests. A sanitised copy is in [docs/memory-export.json](docs/memory-export.json).
- **Used:** a fresh session recalled this context without the project being pasted in again.

![claude-mem memory entries](docs/screenshots/memory_entries.png)

Memory lives in `~/.claude-mem` on the local machine (outside the repo), so the full setup, what was stored, how a teammate can reproduce it, and screenshots are in **[docs/memory-setup.md](docs/memory-setup.md)**.

---

## 🤖 How AI Was Used

The work followed a **Context → Model → Prompt** loop:

1. **Context:** Claude Code read `TASKS.md` and the course `README.md`, asked about the stack (Node/Express + React/Vite), and produced a step-by-step plan before writing any code.
2. **Model:** Sonnet 5.5 for implementation. For documentation, separate sub-agents on **Opus** (architecture), **Sonnet** (API reference) and **Haiku** (testing guide), matched to each document's needs.
3. **Prompt:** small, verifiable steps, each ending in a check:
   - endpoints smoke-tested with cURL
   - sample data run through the real import endpoint
   - test suite with a coverage threshold
   - UI flows driven in headless Chrome (15 scripted checks) and reviewed from screenshots at desktop and phone sizes

**Things I checked or corrected along the way:**

- Sample data showed that **"not urgent"** was classified as *high*. I added negation handling to the classifier.
- The "security audit" sample was classified *urgent*. That is correct under the task's rules, so the sample text was fixed rather than the classifier.
- Vite 8 needs Node 20.19+, but the local machine has Node 20.11, so the project uses Vite 6.
- The colour contrast of the chosen design was measured, and the accent was darkened to meet WCAG AA.
- An empty `<tickets></tickets>` XML file was rejected as a wrong root. It now imports as zero records.
- The documentation sub-agents read the code closely and flagged edge cases, which were then fixed with regression tests:
  - JSON import now accepts the same flat metadata keys and string tags as CSV and XML.
  - Spaces around a value (`" high "`) no longer register as a manual override.
  - A blank assignee is stored as "unassigned" on update, as it already was on create.
  - Overlapping phrases ("steps to reproduce" / "reproduce") no longer inflate confidence.
  - A floating-point rounding slip (0.775 → 0.77) now rounds correctly to 0.78.

---

<div align="center">

*This project was completed as part of the AI-Assisted Development course.*

</div>
