# Architecture: Intelligent Customer Support System

A ticket management API with multi-format bulk import and keyword-based auto-classification, plus a React single-page UI. This document is for reviewers: structure, data flow, and the reasoning behind the main decisions.

| Layer | Stack |
|---|---|
| Backend | Node.js 18+, Express 5 (CommonJS), multer, csv-parse, fast-xml-parser |
| Frontend | React 19, Vite 6, React Router 7, plain CSS design system (light/dark tokens) |
| Storage | In-memory `Map` + append-only classification log array (no database) |
| Tests | Jest + Supertest: 56 tests, about 99% statements / 95% branches |

---

## 1. High-level architecture

```mermaid
flowchart LR
    subgraph Browser
        SPA["React SPA: pages + lib/api.js"]
    end

    subgraph DevServer["Vite dev server :5173"]
        Proxy["Proxy /api/* -> strip /api"]
    end

    subgraph API["Express app :3000"]
        MW["cors + express.json 5mb"]
        Routes["routes/tickets.js + /health, /classification-log"]
        Service["services/ticketService.js"]
        Model["models/ticket.js: validate, build, applyUpdate"]
        Classifier["services/classifier.js: keyword rules"]
        Parsers["services/parsers.js: CSV / JSON / XML"]
        Store[("store.js: tickets Map")]
        Log[("store.js: classification log")]
        Err["middleware/errorHandler.js"]
    end

    SPA -->|"fetch /api/tickets..."| Proxy
    Proxy -->|"HTTP /tickets..."| MW
    MW --> Routes
    Routes --> Service
    Service --> Model
    Service --> Classifier
    Service --> Parsers
    Service --> Store
    Service --> Log
    Routes -. "thrown errors" .-> Err
```

The backend is a classic three-layer design: **routes** translate HTTP to service calls, the **service** owns business rules, and **model / classifier / parsers** are pure functions with no I/O. Only `ticketService` touches `store`.

### API surface

| Method | Path | Handler result |
|---|---|---|
| GET | `/health` | `{ status: "ok" }` |
| GET | `/classification-log` | Full decision log |
| POST | `/tickets` | 201 + ticket (`?auto_classify=true` or body flag) |
| POST | `/tickets/import` | 201 summary if >= 1 record created, else 400 summary |
| GET | `/tickets` | Filter by `category`, `priority`, `status`, `assigned_to`, `customer_id`, `search` |
| GET | `/tickets/:id` | Ticket or 404 |
| PUT | `/tickets/:id` | Updated ticket (override detection) |
| DELETE | `/tickets/:id` | 204 |
| POST | `/tickets/:id/auto-classify` | Classification result |
| GET | `/tickets/:id/classification-log` | Log entries for one ticket (404 if ticket unknown) |

---

## 2. Components

### Backend

| Component | File | Responsibility |
|---|---|---|
| App factory | [app.js](backend/src/app.js) | Builds the Express app without listening: `cors()`, `express.json({ limit: '5mb' })`, `/health`, `/classification-log`, `/tickets` router, 404 + error handler |
| Server entry | [server.js](backend/src/server.js) | Calls `createApp().listen(PORT)`; `PORT` defaults to 3000 |
| Routes | [routes/tickets.js](backend/src/routes/tickets.js) | Thin handlers. `/tickets/import` accepts multipart (`file` field, multer memory storage, 5 MB) or a raw `text/*`, `application/xml` or JSON body. Parses the `auto_classify` flag from query or body |
| Ticket service | [services/ticketService.js](backend/src/services/ticketService.js) | `create`, `get`, `list`, `update`, `remove`, `autoClassify`, `importFile`. Throws `ValidationError` (400, with `details`) and `NotFoundError` (404). Detects manual overrides and writes decision log entries |
| Classifier | [services/classifier.js](backend/src/services/classifier.js) | Keyword lists per category and priority; whole-word regex; ignores keywords directly preceded by `not` / `no` / `never`; returns category, priority, confidence, reasoning, `keywords_found` |
| Parsers | [services/parsers.js](backend/src/services/parsers.js) | `detectFormat` (`?format` > file extension > MIME type), `parseCsv` (csv-parse/sync), `parseJson`, `parseXml` (XMLValidator then XMLParser), `normalizeRecord`. Unparseable input throws `ImportFormatError` (400) |
| Ticket model | [models/ticket.js](backend/src/models/ticket.js) | Enums, `validateTicket` (returns `{ field, message }[]`), `pickWritable` (whitelist), `buildTicket` (id, timestamps, defaults), `applyUpdate` (merge + `resolved_at` rules) |
| Store | [store.js](backend/src/store.js) | In-memory `Map` of tickets, linear `filter`, append-only `classificationLog`, `reset()` for tests |
| Error handler | [middleware/errorHandler.js](backend/src/middleware/errorHandler.js) | Uniform `{ error, details? }` body. Multer: 413 (size) / 400. Body parser: 400 (bad JSON) / 413. Other 4xx pass through. Everything else: logged, returned as a generic 500 |
| Logger | [logger.js](backend/src/logger.js) | Timestamped `info` / `error` to stdout; silent under Jest unless `LOG_LEVEL` is set |

### Frontend

| Component | File | Responsibility |
|---|---|---|
| Vite config | [vite.config.js](frontend/vite.config.js) | Dev/preview proxy: `/api/*` -> `http://localhost:3000` (override with `API_PROXY_TARGET`), `/api` prefix stripped |
| API client | [lib/api.js](frontend/src/lib/api.js) | `fetch` wrapper; every failure becomes `ApiError { message, status, details, data }` (status 0 = network). Import returns the summary even on a 400 |
| Client validation | [lib/validation.js](frontend/src/lib/validation.js) | Mirrors backend rules (required fields, email regex, subject <= 200, description 10-2000); maps server `details` back to form fields |
| App shell | [App.jsx](frontend/src/App.jsx) | Routes, header, `/health` polling every 15 s for an online/offline badge |
| Pages | [pages/](frontend/src/pages/) | `TicketList`, `TicketDetail` (classification + log), `TicketForm` (create/edit, auto-classify toggle), `ImportPage` |
| Design system | [styles.css](frontend/src/styles.css) | CSS custom-property tokens, light/dark via `prefers-color-scheme`; no UI framework |

### Ticket shape (server-owned fields in bold)

**`id`** (UUID), `customer_id`, `customer_email`, `customer_name`, `subject`, `description`, `category` (default `other`), `priority` (default `medium`), `status` (default `new`), **`created_at`**, **`updated_at`**, **`resolved_at`**, `assigned_to`, `tags[]`, `metadata { source, browser, device_type }`, **`classification`** (`null` until classified).

---

## 3. Data flows

### 3a. Bulk import with auto-classification

```mermaid
sequenceDiagram
    autonumber
    participant UI as ImportPage
    participant R as routes/tickets.js
    participant P as parsers.js
    participant S as ticketService
    participant M as models/ticket.js
    participant C as classifier.js
    participant DB as store

    UI->>R: POST /tickets/import?auto_classify=true (multipart "file")
    R->>R: multer memoryStorage, 5 MB limit
    R->>P: detectFormat(format, filename, mimetype)
    P-->>R: "csv" / "json" / "xml" or ImportFormatError 400
    R->>S: importFile(text, format, autoClassify)
    S->>P: parseFile(text, format)
    P-->>S: records[] or ImportFormatError 400
    loop each record
        S->>M: validateTicket(record)
        alt invalid
            M-->>S: errors[]
            S->>S: failed++, errors.push(record index, details)
        else valid
            S->>M: buildTicket(record)
            S->>C: classify(subject, description)
            C-->>S: category, priority, confidence, keywords
            S->>DB: logDecision(auto_classify, trigger on_create)
            S->>DB: save(ticket)
            S->>S: successful++, created_ids.push(id)
        end
    end
    S-->>R: summary {format, total, successful, failed, errors, created_ids}
    R-->>UI: 201 if successful > 0, else 400 (same summary body)
```

Key properties: a file-level problem (unknown format, malformed CSV/JSON/XML, empty file) fails the whole request; a record-level problem only marks that record as failed. Any non-validation error inside the loop is rethrown and becomes a 500.

### 3b. Manual override on update

```mermaid
sequenceDiagram
    autonumber
    participant UI as TicketForm (edit)
    participant R as routes/tickets.js
    participant S as ticketService
    participant M as models/ticket.js
    participant DB as store

    UI->>R: PUT /tickets/:id { category: "billing_question" }
    R->>S: update(id, body)
    S->>DB: getById(id)
    DB-->>S: existing (or NotFoundError 404)
    S->>M: applyUpdate(existing, input)
    Note over M: whitelist fields, merge metadata, set or clear resolved_at
    S->>M: validateTicket(updated)
    M-->>S: [] or ValidationError 400
    S->>S: changed = category/priority that differ from existing
    alt ticket was classified and changed is not empty
        S->>S: classification.overridden = true, add overridden_fields
        S->>DB: logDecision(manual_override, fields, previous, new)
    end
    S->>DB: save(updated)
    R-->>UI: 200 updated ticket
```

A later `POST /tickets/:id/auto-classify` re-runs the classifier and resets `overridden` to `false`.

### 3c. Create with `auto_classify`

```mermaid
sequenceDiagram
    autonumber
    participant UI as TicketForm (new)
    participant R as routes/tickets.js
    participant S as ticketService
    participant C as classifier.js
    participant DB as store

    UI->>R: POST /tickets?auto_classify=true (no category/priority)
    R->>S: create(input without auto_classify, autoClassify true)
    S->>S: validateTicket, then buildTicket (defaults)
    S->>C: classify(ticket)
    C-->>S: result + reasoning
    S->>DB: logDecision(auto_classify, trigger on_create)
    S->>DB: save(ticket)
    R-->>UI: 201 ticket with classification
```

### Classification rules (summary)

| Aspect | Rule |
|---|---|
| Input | `subject + " " + description`, lower-cased |
| Matching | Whole word/phrase (`(?<![a-z0-9])kw(?![a-z0-9])`), so `bug` does not match `debugging`; skipped when directly preceded by `not `, `no ` or `never `. Longer phrases match first and their text is masked, so "steps to reproduce" is not also counted as `reproduce` |
| Category | Most matched keywords wins; ties go to the earlier list (`bug_report`, `account_access`, `billing_question`, `feature_request`, `technical_issue`); none -> `other` |
| Priority | First level with any match in order `urgent`, `high`, `low`; none -> `medium` |
| Confidence | Category: 0.3 if none, else `min(0.95, 0.55 + 0.15n)`. Priority: 0.5 if default, else `min(0.95, 0.65 + 0.1n)`. Overall: average in whole percent, rounded half up |

---

## 4. Design decisions and trade-offs

| Decision | Why | Cost / trade-off |
|---|---|---|
| In-memory `Map` store | Zero setup, fast tests, matches assignment scope | Data lost on restart; single process only; linear scans |
| Keyword classifier instead of ML/LLM | Deterministic, explainable (`reasoning`, `keywords_found`), trivially unit-testable, no external calls or cost | Limited recall: synonyms, typos and context are missed; keyword lists need manual tuning |
| Whole-word regex + simple negation | Removes the most common false positives (`debugging`, `not urgent`) cheaply | Only one-word negation directly before the keyword; `not really urgent` still matches |
| Per-record validation on import | One bad row never blocks the rest; errors reported with 1-based record index and field details | Partial imports are possible; there is no transaction/rollback |
| 201 if >= 1 record imported, 400 if all fail | Clients can branch on status; body is always the same summary shape | A mixed result returns 201; callers must read `failed` |
| Single `validateTicket` returning field errors | Same rules for API, update and import; UI maps errors to fields | Validation runs on the merged ticket in `update`, so it re-checks unchanged fields |
| Server-owned fields via whitelist (`pickWritable`) | Clients cannot set `id`, timestamps or `classification` | Unknown fields are dropped silently, not rejected |
| Express 5 async error propagation | Handlers just `throw`; one central handler formats every error | Relies on Express 5 semantics (would need wrappers on Express 4) |
| App factory (`createApp`) separate from `listen` | Supertest drives the app in-process; no ports in tests | None significant |
| `/api` prefix + Vite proxy | Same-origin in dev (no CORS), and SPA routes like `/tickets/:id` do not collide with API routes on reload | Production needs an equivalent reverse proxy or `VITE_API_URL` |
| Validation duplicated client-side | Instant feedback without a round trip | Two copies to keep in sync; the server stays the source of truth |
| No UI framework, CSS tokens | Small bundle, full control, light/dark via custom properties | More hand-written CSS to maintain |

---

## 5. Security considerations

| Area | Current state |
|---|---|
| Input validation | Every create/update/import record goes through `validateTicket`: required strings, email format, length limits, enum checks for `category`, `priority`, `status`, `metadata.source`, `metadata.device_type`; type checks for `tags`, `assigned_to`, `metadata` |
| Mass assignment | `pickWritable` whitelists client fields; `id`, timestamps and `classification` are server-owned |
| Upload limits | Multer memory storage with a 5 MB `fileSize` limit (413 on overflow); raw text bodies and JSON bodies are also capped at 5 MB |
| XML | `XMLValidator.validate` runs before parsing; parser uses `ignoreAttributes: true` and `parseTagValue: false` (values stay strings); root must be `<tickets>` |
| CSV | Strict parse errors become 400; BOM handled; headers normalised |
| Error disclosure | 500 responses return only `{ error: "Internal server error" }`; the stack is logged server-side |
| Regex safety | Keywords are escaped before building regexes; patterns are fixed, not user-supplied |
| CORS | `cors()` with defaults allows any origin. Acceptable for local dev; must be restricted to known origins in production |
| Authentication / authorization | **Known gap:** none. Any caller can read, modify, delete tickets and read the decision log |
| Rate limiting | **Known gap:** none; large imports are bounded only by the 5 MB limit |
| Logging and PII | Logs carry ticket ids, categories, priorities and counts only; no emails, names or ticket text. This must be kept as a rule for new log lines. Note the 500 path logs `err.stack`, which could include data from an error message |

---

## 6. Performance considerations

### Measured (from [test_performance.test.js](backend/tests/test_performance.test.js), `npm run test:bench`)

| Scenario | Measured | Test budget |
|---|---|---|
| Classify 1,000 tickets (direct function call) | 47 ms | < 500 ms |
| 200 sequential `POST /tickets` via Supertest | 144 ms | < 3 s |
| Import 50-row CSV with auto-classification | 12 ms | < 500 ms |
| `GET /tickets` filter over 5,000 stored tickets | 2.6 ms | < 300 ms |
| 50 concurrent mixed requests | 16.5 ms | < 3 s |

Numbers are from a single local run; treat them as order-of-magnitude.

### Characteristics and limits

| Area | Today | Limit | What would change |
|---|---|---|---|
| Listing / filtering | `O(n)` scan over all tickets, substring `search` | Grows linearly; returns the full result set | Database with indexes on filter fields, full-text index for search, server-side pagination and sorting |
| Classification | 82 keyword regexes, compiled once and cached; each call scans the text once per keyword | Fine for thousands per second | One combined regex per category, or an indexed tokenizer for very large keyword sets |
| Import | Whole file in memory (multer buffer + parsed array), synchronous parsers | 5 MB cap; blocks the event loop during parse | Streaming CSV/XML parsing, background job with progress, batched inserts |
| Decision log | Unbounded in-memory array; per-ticket lookup is a full scan | Memory grows forever | Persist to a table indexed by `ticket_id`, with retention |
| Scaling out | State lives in one process | Cannot run multiple instances | External store (PostgreSQL / Redis) makes the API stateless |

---

## 7. Future improvements

1. Persistence: PostgreSQL (or SQLite for local) behind the existing `store` interface; indexes on filter fields.
2. Authentication and role-based authorization (agent vs admin); restrict CORS to the UI origin.
3. Server-side pagination, sorting and total counts on `GET /tickets`.
4. Streaming import for large files, async job status endpoint, optional all-or-nothing mode.
5. Classifier: configurable keyword lists, broader negation handling ("not very urgent"); optionally an ML/LLM classifier behind the same `classify()` contract, keeping the keyword engine as a fallback and for explainability.
6. Use manual-override log entries as labelled data to measure and tune classifier accuracy.
7. Rate limiting, request ids in logs, structured JSON logging.
8. Share validation rules between frontend and backend (one schema package) to remove duplication.
9. OpenAPI specification generated from routes; frontend tests (component + end-to-end).
