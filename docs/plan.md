# engram — Implementation Plan

**Created:** 2026-02-11
**Status:** In Progress

---

## Decisions

| Decision               | Choice                             | Rationale                               |
| ---------------------- | ---------------------------------- | --------------------------------------- |
| Primary harvester      | OpenCode                           | Most-used tool, real data available     |
| Claude Code harvester  | Deferred                           | Pluggable interface allows adding later |
| Subagent handling      | Configurable: flag / inline / skip | Default: `flag` — harvested but marked  |
| HCS network            | Local-only for POC                 | Simple setup, no funding needed         |
| Package manager        | pnpm                               | Faster, stricter deps                   |
| Module system          | ESM                                | Modern, ecosystem direction             |
| Data directory         | `~/.engram/`                       | Simple, single location                 |
| CLI framework          | Commander                          | Mature, good TS support                 |
| Dedup state file       | `bookmark.json`                    | Avoids confusion with Cursor AI tool    |
| Offline (Anthropic)    | Fail + retry next cycle            | No queue complexity for rare case       |
| Agent memory injection | Opt-in reference                   | Don't auto-modify CLAUDE.md             |
| Tool call filtering    | Tool name + one-line summary       | Enough signal without token bloat       |

---

## Phase 1 — Core Pipeline

**Target:** 1 week
**Goal:** `engram digest` produces a useful journal from real OpenCode sessions.

### Scaffolding

- [x] pnpm init, TypeScript 5.x, ESM
- [x] Vitest, tsx for dev
- [x] Commander CLI entry point
- [x] Directory structure: `src/{cli,harvesters,summarizer,journal,hcs,lib}`
- [x] `.gitignore`, `tsconfig.json`

### Core Types & Interfaces

- [x] `Harvester` interface (detect, harvest) — pluggable
- [x] `HarvestedSession`, `HarvestedMessage` types
- [x] Subagent mode: `'flag' | 'inline' | 'skip'` (configurable)
- [x] Config schema with Zod validation
- [x] Bookmark schema

### Config & Bookmark Management

- [x] `~/.engram/config.json` — create on `init`
- [x] `~/.engram/bookmark.json` — create on first run
- [x] Atomic bookmark writes (temp file + rename) for crash safety

### OpenCode Harvester

- [x] Detect `~/.local/share/opencode/storage/`
- [x] Read sessions, filter by `time.updated > highWatermark`
- [x] Resolve project names via `project/{projectID}.json`
- [x] Read messages + batch-read parts (glob)
- [x] Filter parts: `text` + `tool` only
- [x] Tool summarization: name + one-line description
- [x] Subagent detection via `parentID`
- [x] Map to `HarvestedSession` interface

### Summarizer

- [x] Anthropic SDK client
- [x] System prompt from spec
- [x] Token budget: truncate sessions >50K tokens
- [x] Model: `claude-sonnet-4-20250514`

### Journal Writer

- [x] Append-only daily markdown in `~/.engram/journal/`
- [x] Create with `# YYYY-MM-DD` header if new
- [x] Append with `---` separator + HTML comment metadata
- [x] Date entries by session timestamp

### CLI Commands

- [x] `engram init` — create dirs, config, detect harvesters
- [x] `engram digest` — full pipeline
- [x] `engram digest --dry-run`
- [x] `engram journal [--date]`
- [x] `engram status`

### Tests

- [x] OpenCode harvester: fixture-based unit tests
- [x] Bookmark: advance, idempotency
- [x] Journal writer: create, append, date handling
- [x] Summarizer: mock API, prompt construction

---

## Phase 2 — HCS Integration

**Target:** 1 week
**Goal:** Journal entries hash-committed to local HCS with verifiable chain.

### Infrastructure

- [ ] Docker compose wrapper for `@hashgraph/hedera-local`
- [ ] `engram infra start/stop/status/reset`
- [ ] Health check polling

### HCS Client

- [ ] `@hashgraph/sdk` integration
- [ ] TopicCreateTransaction on `init`
- [ ] TopicMessageSubmitTransaction on digest
- [ ] TopicMessageQuery for verification

### Hash Chain

- [ ] SHA-256 content hash of journal entries
- [ ] `prevHash` linking — stored in bookmark
- [ ] Content-addressed snapshots in `~/.engram/snapshots/` (gzipped)

### Verification & History

- [ ] `engram verify` — hash comparison + chain integrity
- [ ] `engram verify --date`
- [ ] `engram history [--limit]`

### Graceful Degradation

- [ ] Node-down detection during digest
- [ ] Pending commits tracked in bookmark
- [ ] Auto-commit pending on next run with live node

---

## Phase 3 — Context + Automation

**Target:** 1 week
**Goal:** Rolling context for agents, cron automation.

- [ ] Rolling context generator (re-summarize last N days)
- [ ] `engram context [--days N]`
- [ ] `engram cron install/remove` (crontab + launchd)
- [ ] `engram journal --week`
- [ ] E2E integration test: full pipeline with real data
- [ ] Verify no duplicates across multiple runs

---

## Phase 4 — Polish + Portfolio

**Target:** 1 week
**Goal:** Production-ready, publishable.

- [ ] README with architecture diagrams
- [ ] Demo script / walkthrough
- [ ] Error handling hardening
- [ ] Claude Code harvester (if needed)
- [ ] Git backend stub
- [ ] MCP server stub
- [ ] npm publish setup

---

## Open Questions

| #   | Question                       | Status                                |
| --- | ------------------------------ | ------------------------------------- |
| 1   | Summarizer prompt tuning       | Iterate on real data                  |
| 2   | Large session handling         | First/last 20% truncation             |
| 3   | Offline resilience (Anthropic) | Resolved: fail + retry                |
| 4   | Agent memory injection         | Resolved: opt-in                      |
| 5   | Tool call filtering            | Resolved: name + one-liner            |
| 6   | OpenCode part ordering         | Sort by ID prefix (timestamp-encoded) |
| 7   | session_diff enrichment        | Deferred: skip for POC                |
