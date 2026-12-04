# ▶️ How to Run: Homework 2 Support Ticket System

The project has two parts that run side by side:

| Part | Folder | URL |
|------|--------|-----|
| REST API | `homework-2/backend` | http://localhost:3000 |
| Web UI | `homework-2/frontend` | http://localhost:5173 |

## 1. Prerequisites

- **Node.js 18 or newer** (tested with Node 20.11)
- **npm** 9+

```bash
node -v
npm -v
```

> The front-end uses Vite 6 on purpose: Vite 7 and 8 need Node 20.19+.

## 2. Install

```bash
cd homework-2/backend && npm install
cd ../frontend && npm install
```

## 3. Start the API

```bash
cd homework-2/backend
npm start            # or: npm run dev  (restarts on file changes)
```

You should see `Support ticket API listening on http://localhost:3000`. Check it:

```bash
curl http://localhost:3000/health
# {"status":"ok"}
```

## 4. Start the web UI

In a **second terminal**:

```bash
cd homework-2/frontend
npm run dev
```

Open **http://localhost:5173**. The header shows **API online** when the UI can reach the backend.

## 5. Load sample data

Data is kept in memory, so the API starts empty after every restart. Load the samples in either of these ways:

**From the UI:** open **Import** and upload `backend/tests/fixtures/sample_tickets.csv` (50 tickets), `sample_tickets.json` (20) and `sample_tickets.xml` (30), with "Auto-classify" switched on.

**From the command line:**

```bash
cd homework-2/backend/tests/fixtures
for f in sample_tickets.csv sample_tickets.json sample_tickets.xml; do
  curl -s -F "file=@$f" "http://localhost:3000/tickets/import?auto_classify=true"; echo
done
```

To try error handling, import `invalid_tickets.*` (partial success) or `malformed.*` (rejected with a message).

## 6. Run the tests

The tests do not need a running server.

```bash
cd homework-2/backend
npm test                # 56 tests
npm run test:coverage   # coverage table + HTML report in coverage/lcov-report/index.html
npm run test:bench      # benchmark timings
```

## 7. Configuration (optional)

| Variable | Where | Default | Purpose |
|----------|-------|---------|---------|
| `PORT` | backend | `3000` | API port |
| `LOG_LEVEL` | backend | — | Set to any value to see classification/import logs while running tests |
| `API_PROXY_TARGET` | frontend | `http://localhost:3000` | Where the Vite dev server forwards `/api/*` |
| `VITE_API_URL` | frontend | `/api` | Call the API directly instead of through the proxy (e.g. `http://localhost:3000`; CORS is enabled) |

Example: API on another port:

```bash
PORT=4000 npm start                                       # backend
API_PROXY_TARGET=http://localhost:4000 npm run dev        # frontend
```

## 8. Production build of the UI

```bash
cd homework-2/frontend
npm run build      # output in dist/
npm run preview    # serves dist/ on http://localhost:4173 (with the same /api proxy)
```

## 9. Troubleshooting

| Problem | Fix |
|---------|-----|
| UI shows **API offline** / "Cannot reach the API server" | Start the backend (step 3). Make sure it is on port 3000, or set `API_PROXY_TARGET` |
| `EADDRINUSE` on 3000 or 5173 | Another process is using the port: stop it (`lsof -i :3000`) or change `PORT` / run `npx vite --port 5174` |
| Vite error about the Node version | Upgrade to Node 18+ (`node -v`) |
| Tickets disappeared | Expected: storage is in memory. Re-import the samples (step 5) |
| Import says "Cannot determine file format" | Use a `.csv`, `.json` or `.xml` file, or add `?format=csv` |
