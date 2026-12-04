# Testing Guide: Support Ticket System

This guide is for QA engineers. It covers how to run the automated backend tests, where the test data lives, and a manual checklist for the React UI and the API.

The system has two parts:

- **Backend**: Node.js and Express API in `homework-2/backend` (in-memory store, port 3000)
- **Frontend**: React single-page app in `homework-2/frontend` (Vite dev server, port 5173, proxies `/api/*` to the backend)

---

## 1. Test pyramid

The automated suite has 56 Jest tests in 8 files. Most tests are fast, in-process checks at the bottom of the pyramid. A few slow end-to-end and benchmark checks sit at the top.

```mermaid
flowchart TD
    PERF["Performance: 5 tests<br/>test_performance.test.js"]
    INT["Integration: 5 tests<br/>test_integration.test.js"]
    API["API and import: 27 tests<br/>test_ticket_api 11, test_import_csv 6,<br/>test_import_json 5, test_import_xml 5"]
    UNIT["Unit: 19 tests<br/>test_ticket_model 9, test_categorization 10<br/>(model, parsers, classifier)"]
    PERF --- INT --- API --- UNIT
```

| Level | Tests | Scope |
|---|---|---|
| Unit | 19 | Validation rules, ticket construction and updates, classifier rules |
| API / component | 27 | HTTP endpoints via Supertest, CSV/JSON/XML import through the API |
| Integration | 5 | Multi-step workflows across endpoints, bulk import with classification, concurrency |
| Performance | 5 | Timed benchmarks with generous limits |

There are **no automated frontend tests**. The UI is covered by the manual checklist in section 5.

---

## 2. Running the tests

### Prerequisites

- Node.js **18 or newer** (the backend `package.json` declares `"engines": { "node": ">=18" }`)
- npm

### Install

```bash
cd homework-2/backend
npm install
```

Install the frontend dependencies too if you plan to do manual testing:

```bash
cd homework-2/frontend
npm install
```

### Commands

Run all commands from `homework-2/backend`.

| Command | What it does |
|---|---|
| `npm test` | Runs all 8 suites (56 tests). No server is needed: tests call the Express app in-process through Supertest. |
| `npm run test:coverage` | Runs all tests with coverage. Writes an HTML report to `coverage/lcov-report/index.html`. Fails if any global threshold is below 85%. |
| `npm run test:bench` | Runs only `test_performance.test.js` and prints a benchmark table to the console. |
| `npm run generate:samples` | Regenerates `tests/fixtures/sample_tickets.{csv,json,xml}`. Output is deterministic, so re-running produces identical files. |
| `npx jest tests/test_import_csv.test.js` | Runs a single test file. |
| `npx jest -t "malformed"` | Runs only tests whose names match the pattern. |

Each test file resets the in-memory store before every test, so tests do not depend on each other.

### Last verified results

| Check | Result |
|---|---|
| `npm test` | 8 of 8 suites passed, 56 of 56 tests passed |
| Coverage: statements | 98.83% (threshold 85%) |
| Coverage: branches | 94.16% (threshold 85%) |
| Coverage: functions | 100% (threshold 85%) |
| Coverage: lines | 100% (threshold 85%) |

### Running the app for manual testing

Open two terminals.

```bash
# Terminal 1: API on http://localhost:3000
cd homework-2/backend
npm start
```

```bash
# Terminal 2: UI on http://localhost:5173
cd homework-2/frontend
npm run dev
```

Check the API with `curl http://localhost:3000/health`. The expected response is `{"status":"ok"}`.

The backend uses an in-memory store. **Restarting the backend deletes all tickets and the classification log.** Re-import the sample data after each restart.

---

## 3. Automated test suites

| File | Count | What it covers |
|---|---|---|
| `test_ticket_api.test.js` | 11 | Endpoint CRUD. Status codes: 201 create, 200 read and update, 204 delete, 400 validation and malformed JSON, 404 unknown id or route, 413 oversized body, 500 unexpected error. Error body format. Search, filters, `resolved_at` transitions on status change. |
| `test_ticket_model.test.js` | 9 | Field rules: required fields, email format, subject 1 to 200 characters, description 10 to 2000 characters, enums, types of `tags`, `assigned_to` and `metadata`. Defaults, trimming, server-owned fields ignored. `applyUpdate` merges metadata and tracks `resolved_at`. |
| `test_import_csv.test.js` | 6 | CSV parsing and normalization (BOM, header case, blank cells, tag separators). Sample file import (50 rows). Partial failures with record numbers. Malformed and empty files. Format detection by extension, query and MIME type. Upload errors and 413 for files over 5 MB. |
| `test_import_json.test.js` | 5 | JSON array and `{ "tickets": [...] }` forms. Sample import (20 records) with tags and metadata preserved. Invalid records, including non-object entries. Malformed and non-array JSON. Raw `application/json` body. All-invalid file returns 400. |
| `test_import_xml.test.js` | 5 | Nested `<tags>` and `<metadata>`, empty elements, single ticket, entity decoding. Sample import (30 tickets). Invalid records. Malformed XML with line number. Wrong root element. Raw `application/xml` body. |
| `test_categorization.test.js` | 10 | Category keywords (account access, billing, feature request, bug vs. technical issue). Default `other` / `medium` with low confidence. Priority rules and most-severe-wins. Whole-word matching and negation ("not urgent" does not set urgent). Confidence range. Auto-classify storage, manual override flag, reset on re-classify. Classification log per ticket and global. |
| `test_integration.test.js` | 5 | Full lifecycle (create, classify, assign, resolve, close, delete). Bulk import of 50 rows with auto-classify matching expected categories. 25 concurrent creates plus mixed reads and updates. Combined category, priority and status filters across 100 imported tickets. Multi-format import with invalid files. |
| `test_performance.test.js` | 5 | Timed benchmarks (see section 6). |

To find a test by its description, search the file for the test name, for example `grep -n "malformed" tests/*.test.js`.

---

## 4. Sample test data

All files are in `homework-2/backend/tests/fixtures/`. Import them through the UI Import page or with `curl`:

```bash
curl -X POST http://localhost:3000/tickets/import \
  -F "file=@homework-2/backend/tests/fixtures/invalid_tickets.csv"
```

Add `?auto_classify=true` to the URL to classify records on import.

### Valid samples

| File | Format | Records | Expected import result |
|---|---|---|---|
| `sample_tickets.csv` | CSV | 50 data rows (13 columns) | HTTP 201. 50 imported, 0 failed. |
| `sample_tickets.json` | JSON | 20 ticket objects | HTTP 201. 20 imported, 0 failed. |
| `sample_tickets.xml` | XML | 30 `<ticket>` elements | HTTP 201. 30 imported, 0 failed. |

With `?auto_classify=true`, each imported ticket's category and priority match the keywords in its text. The CSV sample is the one checked for this in the integration tests.

### Invalid-record samples (partial success)

Valid records are stored. Invalid records are reported with their record number.

| File | Records | Expected import result |
|---|---|---|
| `invalid_tickets.csv` | 6 data rows | HTTP 201. Total 6, 1 imported, 5 failed. Failed records: 2 (bad email), 3 (description too short), 4 (invalid category, priority, status, source and device type), 5 (missing customer ID and name), 6 (subject over 200 characters). |
| `invalid_tickets.json` | 5 entries | HTTP 201. Total 5, 1 imported, 4 failed. Failed records: 2 (bad email), 3 (tags not an array, invalid metadata values), 4 (empty subject, short description, invalid status), 5 (entry is a string, not an object; reported as field `body`). |
| `invalid_tickets.xml` | 4 `<ticket>` elements | HTTP 201. Total 4, 1 imported, 3 failed. Failed records: 2 (bad email), 3 (invalid priority and device type), 4 (missing customer ID, name and description too short). |

### Malformed and edge-case samples (rejected file)

| File | Problem | Expected HTTP status and message |
|---|---|---|
| `malformed.csv` | Unclosed quote | 400. Message starts with `Malformed CSV: Quote Not Closed`. |
| `malformed.json` | Truncated JSON | 400. Message starts with `Malformed JSON:`. |
| `malformed.xml` | Unclosed tag | 400. Message `Malformed XML: <parser message> (line N)`. |
| `not_array.json` | Object with no `tickets` array | 400. `JSON must be an array of tickets or an object with a "tickets" array`. |
| `wrong_root.xml` | Root element is `<orders>` | 400. `XML root element must be <tickets> containing <ticket> elements`. |
| `empty.csv` | Zero bytes | 400. `Uploaded file is empty`. |

Files that the parser can read but that contain no tickets (for example a CSV with only a header row) return 400 with `total: 0`. This case is created inline in the tests and has no fixture file.

### Regenerating the sample files

`npm run generate:samples` rewrites the three sample files. Running it does not change the content: the output was confirmed identical to the committed files. Only run it on purpose, because it overwrites the files.

---

## 5. Manual testing checklist

Start both servers (section 2). Use a fresh backend start for a clean store. Expected behavior is taken from the current UI code.

### 5.1 Setup

- [ ] `curl http://localhost:3000/health` returns `{"status":"ok"}`.
- [ ] http://localhost:5173 loads and redirects to `/tickets`.
- [ ] Header shows the green **API online** indicator.
- [ ] Import `sample_tickets.csv` (section 5.7). The list then shows 50 tickets.

### 5.2 Ticket list, filters, search

- [ ] Four summary tiles are shown: **All tickets**, **New**, **Urgent & open**, **Resolved**. Each tile shows a count.
- [ ] Clicking a tile filters the list and marks the tile as pressed (`aria-pressed`). Clicking it again clears the filter.
- [ ] The table shows 15 tickets per page. **Previous** and **Next** work, and the label reads "Page X of Y".
- [ ] Each row shows subject, customer name and email, category, priority, status, assignee and time since creation.
- [ ] Category, priority and status dropdowns filter the list. Each selection appears in the URL query string.
- [ ] **Clear filters** resets all filters and the search box.
- [ ] Search matches text in subject, description, customer name and email, and is case-insensitive. Try `invalid credentials` and `JANE` (or any customer name in the sample data).
- [ ] Search updates about 300 ms after typing stops, without pressing Enter.
- [ ] A search with no matches shows an empty state with a **Clear filters** button.
- [ ] Sort options work: **Newest first**, **Oldest first**, **Priority** (urgent first), **Recently updated**.
- [ ] Reloading the page keeps filters that are in the URL.

### 5.3 Create a ticket: validation errors

Open **New ticket**.

- [ ] Click **Create ticket** with all fields empty. Each required field shows an error, and focus moves to the first error field.
- [ ] Enter a subject of 201 characters. The error reads "Keep the subject to 200 characters or fewer". A subject of 200 characters is accepted.
- [ ] Enter a description of 9 characters. It is rejected. A description of 10 characters is accepted.
- [ ] Enter an email such as `not-an-email`. It is rejected.
- [ ] Fix all errors and save. The app opens the new ticket's detail page and shows a "Ticket created" toast.

### 5.4 Create a ticket: auto-classify

- [ ] On the new-ticket form, **Auto-classify on save** is checked by default.
- [ ] With the box checked, the category and priority dropdowns are disabled and show "Set automatically".
- [ ] Enter subject `Production down` and a description that contains "production down". Save.
- [ ] The toast says the ticket was created with automatic classification.
- [ ] The detail page shows priority **Urgent** and a classification card with a confidence value and the keywords found.
- [ ] Repeat with the checkbox cleared. The dropdowns are enabled. The category and priority you choose are saved as entered.

### 5.5 Edit a ticket: manual override

- [ ] Open an auto-classified ticket and click **Edit**.
- [ ] Change the category or priority and save. The toast notes that the change is recorded as a manual override.
- [ ] On the detail page, the classification card shows **Manually overridden** and the changed field name(s).
- [ ] The **Decision history** section has a new "Manual override of ..." entry with the old and new values.
- [ ] Edit only the subject or description. The override flag is not added for those fields.

### 5.6 Status changes, auto-classify button, decision history

- [ ] On the detail page, change the status with the quick status dropdown. The toast reads "Status updated".
- [ ] Set status to **Resolved**. The **Resolved** field in the details panel shows a date and time.
- [ ] Set status to **Closed**. The resolved date stays the same.
- [ ] Set status back to **In progress**. The resolved field returns to "—".
- [ ] Click **Auto-classify**. The button shows "Classifying…", then a toast shows category, priority and confidence.
- [ ] After auto-classify, **Decision history** has an "Auto-classified as ..." entry marked "on request".
- [ ] The decision history lists the newest entry first.
- [ ] Auto-classify a ticket that was edited manually. The override flag is cleared and the priority returns to the computed value.

### 5.7 Import

Open **Import** in the header.

- [ ] Drag `sample_tickets.json` onto the drop zone. The file name and size appear.
- [ ] Use **browse** to select a file. The file picker accepts `.csv`, `.json` and `.xml`.
- [ ] Select a `.txt` file. It is rejected with "is not supported. Choose a .csv, .json or .xml file."
- [ ] The **Remove** button clears the selected file.
- [ ] Import `sample_tickets.json` with **Auto-classify imported tickets** checked. The toast reads "Import complete" and the summary shows 20 of 20 records.
- [ ] Import `invalid_tickets.csv`. The toast reads "Import finished with errors" (1 imported, 5 failed). A **Records with errors** list shows record numbers and messages.
- [ ] Import `invalid_tickets.json` and `invalid_tickets.xml`. Each shows its own summary and error list.
- [ ] Import `malformed.xml`. The toast reads "Import failed" and includes the "Malformed XML" message.
- [ ] **View tickets** after an import opens the list with the new tickets.
- [ ] **Import another file** resets the page for another upload.

### 5.8 Delete with confirmation

- [ ] On a ticket detail page, click **Delete**. The dialog "Delete this ticket?" opens.
- [ ] Click **Cancel**. The dialog closes and the ticket is still there.
- [ ] Open the dialog again and press **Esc**. The dialog closes and the ticket is still there.
- [ ] Open the dialog again and click the backdrop outside it. The dialog closes.
- [ ] Open the dialog and confirm with **Delete ticket**. The toast reads "Ticket deleted" and the app returns to the list. The ticket no longer appears.
- [ ] Open the deleted ticket's URL directly. The page shows a "not found" message with a link back to the list.

### 5.9 Mobile layout (narrow window)

Resize the browser window to 760 px wide or less, or use DevTools device mode.

- [ ] The brand name and the nav labels are hidden. The nav icons remain and are tappable.
- [ ] The **New ticket** button shows only its icon.
- [ ] The ticket table turns into stacked cards, with each cell labelled (for example "Priority").
- [ ] Summary tiles wrap to two per row at 960 px or less.
- [ ] Filter dropdowns and search remain usable and do not overflow the screen.
- [ ] The detail page and form stack into one column with no horizontal scrolling.
- [ ] The confirmation dialog fits on screen.

### 5.10 Dark mode

The app follows the operating system setting. There is no in-app toggle.

- [ ] Switch the OS to dark appearance (macOS: System Settings, Appearance). Reload the app. The app uses dark surfaces.
- [ ] Switch back to light appearance. Reload. The app uses light surfaces.
- [ ] In both modes, badges, status labels, the confirmation dialog and the toasts are readable.
- [ ] The **Delete** button and the danger-styled text remain readable in both modes.

### 5.11 Keyboard navigation

- [ ] On first load, press **Tab**. A "Skip to content" link appears. Press **Enter** to jump to the main content.
- [ ] Every focusable control shows a visible focus ring.
- [ ] Tab reaches the header links, the **New ticket** button, the summary tiles, the search box, the filter dropdowns and the table links.
- [ ] Summary tiles toggle with **Enter** or **Space**.
- [ ] On the detail page, the quick status dropdown and **Auto-classify** are reachable with Tab and operate with the keyboard.
- [ ] Open the delete dialog with the keyboard. Focus starts on **Cancel**. Tab stays inside the dialog. **Esc** closes it.
- [ ] Form errors can be reached and fixed without a mouse.

### 5.12 API offline indicator

- [ ] With the app open and online, stop the backend (Ctrl+C in the backend terminal).
- [ ] Within about 15 seconds, the header indicator changes to **API offline** in red.
- [ ] Hovering the indicator shows the tooltip "Start the backend: cd backend && npm start".
- [ ] Reload the list or open a ticket. The page shows a "Cannot reach the API server" error (in the toast or the page, depending on the action).
- [ ] Start the backend again with `npm start`. Within about 15 seconds the indicator returns to **API online**.
- [ ] Note that the ticket data is gone after the restart. Re-import the samples if needed.

### 5.13 API smoke checks (curl)

Optional. Run against `http://localhost:3000`.

- [ ] `POST /tickets` with a valid body returns 201. The response includes `category: "other"` and `priority: "medium"`.
- [ ] `POST /tickets` with `subject` missing returns 400 with `"error": "Validation failed"` and a `details` array.
- [ ] `POST /tickets` with invalid JSON returns 400 `{"error":"Request body is not valid JSON"}`.
- [ ] `GET /tickets/does-not-exist` returns 404.
- [ ] `DELETE /tickets/<id>` returns 204 with an empty body.
- [ ] `GET /nope` returns 404 with `"error": "Route GET /nope not found"`.

---

## 6. Performance benchmarks

`test_performance.test.js` checks five operations against time limits. The limits are deliberately generous because CI and developer machines vary.

| Benchmark | Typical result | Verification run | Limit |
|---|---|---|---|
| Classify 1,000 tickets | 47 ms | 53.9 ms | 500 ms |
| 200 sequential `POST /tickets` (auto-classify on) | 144 ms | 157.3 ms | 3 s |
| Import 50-row CSV with classification | 12 ms | 11.2 ms | 500 ms |
| `GET /tickets` filtered, 5,000 stored tickets | 2.6 ms | 2.6 ms | 300 ms |
| 50 concurrent mixed requests | 16.5 ms | 16.5 ms | 3 s |

"Typical result" is the reference run. "Verification run" is the most recent run on the development machine (2026-12-05). Timings vary from run to run, so compare against the limit, not against the reference value.

### How to re-run

```bash
cd homework-2/backend
npm run test:bench
```

The command prints the table with the measured `ms` and `limit_ms` for each benchmark. The benchmark tests also fail on their own if a timing exceeds its limit.

---

## 7. Writing new tests

- **Use the shared helpers** in `tests/helpers.js`:
  - `validTicket(overrides)` returns a valid ticket payload. Pass only the fields your test changes, for example `validTicket({ priority: 'urgent' })`.
  - `freshApp()` resets the in-memory store and returns a new Express app. Call it in `beforeEach`, as the existing files do.
  - `store` is the same store object used by the app, if a test needs to inspect or seed data directly.
- **Use fixtures for import tests.** Use `fixturePath('name')` to get a path for `.attach('file', ...)`, and `readFixture('name')` to read the text. Do not hard-code absolute paths.
- **Import through the API for end-to-end checks.** Use `request(app).post('/tickets/import').attach('file', fixturePath(...))`.
- **Unit-test parsers and rules directly.** Import `parseCsv`, `parseJson`, `parseXml` from `src/services/parsers`, `classify` from `src/services/classifier`, and `validateTicket` and related functions from `src/models/ticket`.
- **Mock failures with `jest.spyOn`.** The API test that checks the 500 response spies on `service.list` and restores it with `mockRestore()`. Always restore spies.
- **Keep fixtures deterministic.** If you need more sample data, extend `scripts/generate-sample-data.js` and regenerate. Do not hand-edit the generated sample files.
- **Run the whole suite before you commit.** Use `npm test`, and `npm run test:coverage` if you touched `src/`. Coverage must stay at or above 85% for each global metric.
