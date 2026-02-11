# engram v2 — Design Specification

**Version:** 0.2.0-draft
**Date:** 2026-02-10
**Status:** RFC / Pre-implementation

---

## 1. What Is This?

engram is a **daily work journal with an immutable hashgraph backbone**. It harvests your coding session history from tools like Claude Code and OpenCode, summarizes them via Claude API, and commits each summary to a local Hedera Consensus Service (HCS) topic — giving you a tamper-proof, traceable record of everything you've worked on.

The goal: you wake up, run one command, and get a brief of yesterday's work, open threads, and what needs attention. Over time, the journal becomes a long-running memory that any AI agent can read.

---

## 2. Problem

AI coding agents are stateless between sessions. Existing memory solutions (CLAUDE.md, MEMORY.md, auto-memory) are project-scoped and mutable — they get compacted, overwritten, and lose context. There's no cross-project view of what you've been working on, no traceability, and no tamper-proofing.

Meanwhile, the raw session data already exists:
- Claude Code stores full transcripts as JSONL in `~/.claude/projects/`
- OpenCode stores session/message JSON in `~/.local/share/opencode/storage/`

Nobody is reading this data, connecting it across projects, or making it useful.

---

## 3. Solution Overview

A scheduled pipeline that:

1. **Harvests** new session data from coding tools (read-only, bookmark-based)
2. **Summarizes** via Claude API into structured journal entries
3. **Commits** summary hashes to a local HCS topic (immutable receipt)
4. **Maintains** a rolling context file that any agent can consume

```
Trigger (cron / manual / wake)
    |
    v
Read bookmark -> "what's new since last run?"
    |
    +-- nothing new -> exit cleanly
    |
    +-- new sessions found
    |       |
    |       v
    |   Harvest raw transcripts
    |       |
    |       v
    |   Claude API: summarize delta
    |       |
    |       v
    |   Append to journal/2026-02-10.md
    |       |
    |       v
    |   Hash summary -> commit to HCS topic
    |       |
    |       v
    |   Advance bookmark
    |       |
    |       v
    |   (Optional) Regenerate rolling-context.md
    |
    v
Done
```

---

## 4. Architecture

```
+---------------------------------------------------+
|  Existing Tool Storage (read-only)                 |
|                                                    |
|  Claude Code:                                      |
|    ~/.claude/projects/**/*.jsonl                    |
|    ~/.claude/history.jsonl (global index)           |
|                                                    |
|  OpenCode:                                         |
|    ~/.local/share/opencode/storage/                 |
|      session/{projectHash}/{sessionID}.json         |
|      message/{sessionID}/msg_{messageID}.json       |
|      part/{messageID}/{partID}.json                 |
|                                                    |
|  (Future: git log, Cursor, etc.)                   |
+------------------+--------------------------------+
                   |  read
                   v
+---------------------------------------------------+
|  engram                                            |
|                                                    |
|  +--------------+  +--------------+                |
|  |  Harvester:  |  |  Harvester:  |                |
|  |  Claude Code |  |  OpenCode    |                |
|  +------+-------+  +------+-------+                |
|         |                  |                        |
|         +------+-----------+                        |
|                |  merged session data                |
|                v                                     |
|  +------------------------+                          |
|  |  Summarizer            |                          |
|  |  (Claude API)          |                          |
|  +----------+-------------+                          |
|             |  structured summary                    |
|             v                                        |
|  +------------------------+  +----------------------+|
|  |  Journal Writer        |  |  HCS Committer       ||
|  |  append to daily .md   |  |  hash -> topic msg   ||
|  +----------+-------------+  +----------+-----------+|
|             |                            |            |
|             v                            v            |
|  +------------------------+  +----------------------+|
|  |  ~/.engram/            |  |  Hedera Local Node   ||
|  |    journal/            |  |  (Docker)            ||
|  |    rolling-context.md  |  |  :50211 / :5551      ||
|  |    bookmark.json       |  |                      ||
|  |    config.json         |  |                      ||
|  +------------------------+  +----------------------+|
+------------------------------------------------------+
```

---

## 5. Component Details

### 5.1 Bookmark (Dedup + Incremental Processing)

The bookmark tracks what has already been processed. This is what makes multiple runs per day safe — no duplicates, no missed sessions.

```json
// ~/.engram/bookmark.json
{
  "lastRun": "2026-02-10T13:00:00Z",
  "harvesters": {
    "claude-code": {
      "processedSessions": {
        "abc-123-def": "2026-02-10T12:47:33Z",
        "ghi-456-jkl": "2026-02-10T11:30:00Z"
      },
      "highWatermark": "2026-02-10T12:47:33Z"
    },
    "opencode": {
      "processedSessions": {
        "session_789": "2026-02-10T12:51:00Z"
      },
      "highWatermark": "2026-02-10T12:51:00Z"
    }
  }
}
```

**Behavior:**
- Each run reads the bookmark, harvests only sessions with timestamps after the high watermark
- If no new sessions -> exit with no commit, no journal append
- On success -> bookmark advances to include newly processed sessions
- Bookmark is updated **after** HCS commit succeeds (crash safety)

**Edge cases:**
- Machine off all evening -> next run catches yesterday's sessions. Journal entries are dated by session timestamp, not run time.
- Run 5x per day -> each run appends only new material. Days with lots of activity get richer journal entries.
- Crash mid-run -> bookmark hasn't advanced, next run reprocesses. Idempotent.

### 5.2 Harvesters

Read-only modules that extract session data from tool-specific storage formats.

#### Claude Code Harvester

```typescript
interface HarvestedSession {
  id: string;
  tool: 'claude-code' | 'opencode';
  project: string;           // derived from path encoding
  startTime: string;         // ISO timestamp
  endTime: string;
  messages: HarvestedMessage[];
  isSubagent?: boolean;      // flagged if this is a subagent session
  parentSessionId?: string;  // link to parent session if subagent
  tokenUsage?: {
    input: number;
    output: number;
  };
}

interface HarvestedMessage {
  role: 'user' | 'assistant';
  content: string;           // text only, tool calls stripped/summarized
  timestamp: string;
}
```

**Source:** `~/.claude/projects/[encoded-path]/[session-uuid].jsonl`

JSONL format — each line is a JSON object with `type`, `message`, `timestamp`. The harvester:
- Scans all project directories for .jsonl files
- Filters by modification time > bookmark highWatermark
- Parses JSONL, extracts user/assistant messages
- Merges streamed assistant messages by `message.id` (multiple JSONL lines per response)
- Strips tool_use/tool_result blocks down to summaries (e.g., "edited file X", "ran command Y")
- Derives project name from the encoded directory path

#### OpenCode Harvester

**Source:** `~/.local/share/opencode/storage/`
```
storage/
  project/{projectID}.json                   # project metadata (worktree path)
  session/{projectID}/{sessionID}.json       # session metadata + timestamps
  message/{sessionID}/{messageID}.json       # message envelopes (metadata only)
  part/{messageID}/{partID}.json             # actual content (text, tool, reasoning, etc.)
```

The harvester:
- Reads session JSONs, filters by `time.updated` > bookmark highWatermark
- Resolves project name via `project/{projectID}.json`
- For matching sessions, reads associated message files from `message/{sessionID}/`
- For each message, batch-reads parts from `part/{messageID}/` (glob pattern)
- Filters parts: keeps `text` and `tool` types, skips `step-start/finish`, `reasoning`, `file`, `patch`
- For `tool` parts: extracts tool name + one-line summary
- Detects subagent sessions via `parentID` field
- Maps to the same `HarvestedSession` interface

#### Future Harvesters

Any tool that stores session history on disk can be supported. The interface is:

```typescript
interface Harvester {
  name: string;

  /** Check if this tool's data exists on this machine */
  detect(): Promise<boolean>;

  /** Return sessions newer than the given timestamp */
  harvest(since: string): Promise<HarvestedSession[]>;
}
```

Candidates: Cursor (`.cursor/` — format TBD), Aider (`.aider.chat.history.md`), Windsurf, git log.

### 5.3 Summarizer

A single Claude API call that transforms raw harvested sessions into a structured journal entry.

**Input:** Array of `HarvestedSession` objects from all harvesters.

**System prompt:**

```
You are a work journal assistant. You receive raw AI coding session
transcripts from today and produce a concise, structured summary.

Output format (markdown):

## {time_range} — {primary_activity}

**Projects:** {comma-separated project names}

### What was done
- {concise bullet points of actual work completed}

### Decisions made
- {any architectural, technical, or process decisions with brief rationale}

### Unfinished / blocked
- {things started but not completed, with enough context to resume}

### Notable
- {bugs found, surprises, learnings — only if genuinely notable, skip if nothing}

Rules:
- Be concise. Each bullet should be 1-2 sentences max.
- Use project names to disambiguate when sessions span multiple projects.
- Focus on WHAT and WHY, not HOW (skip implementation details).
- If a session was mostly exploration/research with no concrete output, say so briefly.
- Omit empty sections.
```

**Token budget:** The harvester should truncate individual sessions if they exceed ~50K tokens to stay within the Claude API context window. Strategy: keep first and last 20% of messages, summarize the middle with a "[... N messages omitted ...]" marker. In practice, most sessions are well under this.

**Model:** Claude Sonnet (good enough for summarization, cheaper than Opus).

**Cost estimate:** ~$0.01-0.05 per digest run depending on session volume.

### 5.4 Journal Writer

Appends the summarized entry to the day's journal file.

```
~/.engram/journal/
  2026-02-09.md
  2026-02-10.md    <- today
```

**File format:**

```markdown
# 2026-02-10

<!-- engram digest | run: 2026-02-10T09:15:00Z | seq: 14 | hash: sha256:a1b2... -->

## 09:00-10:30 — Auth middleware refactor

**Projects:** webapp-api

### What was done
- Migrated session-based auth to JWT token verification
- Updated all route handlers to use new middleware

### Decisions made
- JWT over sessions: needed for stateless horizontal scaling

### Unfinished / blocked
- Error handling for expired tokens — started but needs edge case testing

---

<!-- engram digest | run: 2026-02-10T13:00:00Z | seq: 15 | hash: sha256:c3d4... -->

## 11:00-12:45 — Webhook reliability improvements

**Projects:** payment-service

### What was done
- Identified root cause of webhook failures: 3s timeout too aggressive
- Increased to 10s with exponential backoff

### Notable
- Found that the retry queue was silently dropping messages after 5 attempts

---
```

Each append includes an HTML comment with metadata: run timestamp, HCS sequence number, and content hash. This ties the human-readable journal to the immutable HCS record.

**Append behavior:**
- If `journal/2026-02-10.md` doesn't exist -> create with `# 2026-02-10` header
- If it exists -> append new entry with `---` separator
- Multiple runs per day build up the file progressively
- File only grows within a day. Never modified after the day passes.

### 5.5 HCS Committer

Hashes the journal entry and submits to a local HCS topic.

**What gets committed to HCS:**

```json
{
  "v": 1,
  "type": "digest",
  "date": "2026-02-10",
  "hash": "sha256:a1b2c3d4...",
  "prevHash": "sha256:x9y8z7w6...",
  "runTimestamp": "2026-02-10T13:00:00Z",
  "sessionsProcessed": 3,
  "tools": ["claude-code", "opencode"],
  "projects": ["webapp-api", "payment-service"]
}
```

**Note:** The journal content itself is NOT stored on HCS — only the hash and metadata. Content stays local in `~/.engram/journal/`. HCS provides the tamper-proof index.

**Hash chain:** Each commit references the previous commit's hash (`prevHash`), creating a linked chain. If any historical journal entry is modified, the chain breaks and verification detects it.

**Topic structure:** One HCS topic per engram installation. Created on `init`, topic ID stored in `config.json`.

### 5.6 Rolling Context

A continuously-maintained summary of recent work — the thing agents actually read.

```
~/.engram/rolling-context.md
```

**Generated by:** Re-summarizing the last N days of journal entries via Claude API.

**Format:**

```markdown
# Work Context
_Last updated: 2026-02-10T13:00:00Z_

## Currently Active

### webapp-api
- Migrating auth from sessions to JWT (in progress)
- Remaining: error handling for expired tokens, integration tests
- Last touched: 2026-02-10

### payment-service
- Webhook reliability improvements (completed 2026-02-10)
- Monitoring still needed for retry queue

## Recently Completed
- payment-service: timeout fix deployed (2026-02-10)
- webapp-api: database migration scripts (2026-02-08)

## Stale Threads (no activity >3 days)
- docs-site: outline drafted 2026-02-05, not touched since

## Decisions Log (last 7 days)
- webapp-api: JWT over sessions for stateless scaling (2026-02-10)
- payment-service: exponential backoff for retries (2026-02-10)
```

**Update strategy:**
- Regenerated on each `digest` run (or on explicit `context` command)
- Window: last 7 days of journal entries by default (configurable)
- Also committed to HCS (same hash + commit pattern)

**How agents consume this:**
- Claude Code: add to CLAUDE.md or reference via instruction: "read ~/.engram/rolling-context.md for cross-project context"
- OpenCode: symlink or copy into project workspace
- Any tool: it's just a markdown file at a known path

---

## 6. CLI Interface

```bash
# Setup
npx engram init                    # create HCS topic, bookmark, directory structure
npx engram infra start             # start local Hedera node (Docker)
npx engram infra stop              # stop node (preserves data)
npx engram infra status            # check node health

# Daily use
npx engram digest                  # harvest + summarize + commit (incremental)
npx engram digest --date 2026-02-09  # harvest for a specific date (backfill)
npx engram digest --dry-run        # show what would be processed, don't commit

npx engram context                 # regenerate rolling-context.md
npx engram context --days 14       # use a wider window

# Inspection
npx engram status                  # show bookmark state, last run, node health
npx engram history                 # list all HCS commits
npx engram history --limit 10      # last 10 commits
npx engram verify                  # check all journal hashes vs HCS chain
npx engram verify --date 2026-02-10  # verify specific day

# Journal
npx engram journal                 # print today's journal
npx engram journal --date 2026-02-09
npx engram journal --week          # this week's entries

# Cron helper
npx engram cron install            # install system cron entries
npx engram cron remove             # remove them
```

### Cron Configuration

```bash
# Installed by `engram cron install`
# Runs every 2 hours during typical work hours + end of day

0 9,11,13,15,17,19,21,23 * * *  npx engram digest >> ~/.engram/cron.log 2>&1
```

Alternatively, on macOS, a launchd plist that triggers on:
- Schedule (every 2 hours)
- Wake from sleep (catch sessions from before lid-close)

```xml
<!-- ~/Library/LaunchAgents/com.engram.digest.plist -->
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.engram.digest</string>
  <key>ProgramArguments</key>
  <array>
    <string>npx</string>
    <string>engram</string>
    <string>digest</string>
  </array>
  <key>StartInterval</key>
  <integer>7200</integer>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
```

---

## 7. Verification & Integrity

### Hash Chain Verification

```bash
$ npx engram verify

Verifying journal integrity against HCS topic 0.0.1234...

  #12  2026-02-08  sha256:f1e2d3...  OK matches
  #13  2026-02-09  sha256:a4b5c6...  OK matches
  #14  2026-02-10  sha256:78d9e0...  OK matches
  #15  2026-02-10  sha256:b1c2a3...  OK matches

  Hash chain: OK intact (no gaps, all prevHash links valid)

  4 commits verified. All clear.
```

### Detecting Tampering

If someone (or something) edits a historical journal file:

```bash
$ npx engram verify

  #12  2026-02-08  sha256:f1e2d3...  MISMATCH
       Expected: sha256:f1e2d3...
       Actual:   sha256:99aa88...
       File has been modified since commit.

  #13  2026-02-09  sha256:a4b5c6...  OK matches
  ...

  Hash chain: BROKEN at #12

  WARNING: Journal file for 2026-02-08 does not match its HCS commit.
  This could indicate tampering, corruption, or accidental editing.
```

### Gap Detection

HCS sequence numbers are monotonic. If the topic has seq 12, 13, 15 (missing 14), verification flags it:

```
  Hash chain: gap detected — sequence 14 missing
  Possible cause: commit failed mid-run. Run `engram digest` to attempt recovery.
```

---

## 8. Data Model

### Directory Structure

```
~/.engram/
  config.json                # HCS topic ID, operator credentials, settings
  bookmark.json              # harvester high-water marks
  cron.log                   # cron output log
  journal/
    2026-02-08.md            # daily journal (append-only within the day)
    2026-02-09.md
    2026-02-10.md
  rolling-context.md         # agent-consumable work state
  snapshots/                 # content-addressed backup of each committed entry
    sha256-a1b2c3d4.gz
    sha256-c3d4e5f6.gz
```

### config.json

```json
{
  "version": 1,
  "topicId": "0.0.1234",
  "network": "local",
  "operatorId": "0.0.2",
  "operatorKey": "302e020100300506...",
  "summarizer": {
    "model": "claude-sonnet-4-20250514",
    "apiKeyEnv": "ANTHROPIC_API_KEY"
  },
  "context": {
    "windowDays": 7
  },
  "harvesters": {
    "claude-code": {
      "enabled": false,
      "path": "~/.claude/projects"
    },
    "opencode": {
      "enabled": true,
      "path": "~/.local/share/opencode/storage"
    }
  },
  "subagentMode": "flag"
}
```

---

## 9. Infrastructure

### Local Hedera Node

Managed by engram, wrapping `@hashgraph/hedera-local`:

```bash
npx engram infra start    # docker compose up
npx engram infra stop     # docker compose down (preserves volumes)
npx engram infra status   # health check
npx engram infra reset    # nuclear: wipe all data
```

**Requirements:**
- Docker Desktop with 4+ CPU cores, 8GB+ RAM allocated
- ~5GB disk for the node containers
- Ports: 50211 (consensus), 5551 (mirror), 8545 (JSON-RPC)

**Note:** The local node must be running for `digest` and `verify` to work. If the node is down, the harvester + summarizer still runs but the HCS commit is queued and retried on next run when the node is available. This means cron can still generate journal entries even if Docker isn't running — they just won't have HCS backing until the node comes up.

### Dependencies

```json
{
  "dependencies": {
    "@hashgraph/sdk": "^2.x",
    "@anthropic-ai/sdk": "^0.x",
    "commander": "^12.x",
    "chalk": "^5.x",
    "glob": "^10.x",
    "zlib": "built-in"
  },
  "devDependencies": {
    "typescript": "^5.x",
    "vitest": "^2.x",
    "tsx": "^4.x"
  }
}
```

No vector DB. No embedding API. No external services beyond Docker + Anthropic API.

---

## 10. Future: Git as Parallel Backend

The journal directory (`~/.engram/journal/`) is inherently git-friendly — it's just markdown files that grow by append. A future addition:

```bash
npx engram git init       # git init the journal directory
npx engram git sync       # commit + push to remote
```

This would provide:
- **Cross-machine sync** via git push/pull
- **Secondary integrity** via git's own hash chain
- **GitHub-hosted backup** of your entire work history
- **Diffing** via standard git tools

Git and HCS serve complementary roles:
- HCS: immutable local notarization (can't rewrite even with --force)
- Git: distributed sync + collaboration + backup (can rewrite, but that's detectable)

The adapter interface is designed so this is additive — the core pipeline doesn't change.

---

## 11. Future: MCP Server

For agents that support MCP, engram can expose tools:

```json
{
  "tools": [
    {
      "name": "engram_context",
      "description": "Get current cross-project work context"
    },
    {
      "name": "engram_journal",
      "description": "Read journal entries for a date range",
      "parameters": { "from": "string", "to": "string" }
    },
    {
      "name": "engram_history",
      "description": "Show HCS commit history"
    }
  ]
}
```

This lets agents actively query your work history rather than passively reading a file.

---

## 12. Implementation Phases

### Phase 1 — Core Pipeline (target: 1 week)
- [ ] Project scaffolding (TypeScript, Commander CLI, pnpm, ESM)
- [ ] Config + bookmark management
- [ ] OpenCode harvester (JSON session/message/part parser)
- [ ] Harvester interface (pluggable, future harvesters)
- [ ] Claude API summarizer
- [ ] Journal writer (append model)
- [ ] Basic CLI: `init`, `digest`, `journal`, `status`
- [ ] Unit tests for harvester + bookmark logic

### Phase 2 — HCS Integration (target: 1 week)
- [ ] Docker compose wrapper for local Hedera node
- [ ] HCS client: create topic, submit message, query messages
- [ ] Hash chain: SHA-256 content hash + prevHash linking
- [ ] Snapshot storage (content-addressed, gzipped)
- [ ] CLI: `infra start/stop/status`, `verify`, `history`
- [ ] Graceful degradation when node is offline

### Phase 3 — Context + Automation (target: 1 week)
- [ ] Rolling context generator
- [ ] CLI: `context`, `digest --dry-run`
- [ ] Cron installation helper (cron + launchd)
- [ ] Integration test: full pipeline end-to-end

### Phase 4 — Polish + Portfolio (target: 1 week)
- [ ] README with architecture diagrams
- [ ] Demo script / recorded walkthrough
- [ ] Error handling hardening
- [ ] Git backend stub (future-proofing)
- [ ] MCP server stub
- [ ] npm publish setup

---

## 13. Open Questions

1. **Summarizer prompt tuning.** The structured format in SS5.3 is a starting point. May need iteration based on real session data. Some sessions are 5 minutes of "fix a typo," others are 3-hour deep dives. The prompt needs to handle both gracefully.

2. **Large session handling.** A 200K token Claude Code session can't be sent whole to the summarizer API. Strategy: truncate to first/last 20%, or chunk and summarize in stages? Chunked summarization is more thorough but costs more.

3. **Offline resilience.** If Anthropic API is down, should digest queue the raw harvested data for later summarization? Or just fail and retry next cron cycle? **Decision: fail + retry next cycle.**

4. **Journal as agent memory.** Should rolling-context.md be automatically injected into CLAUDE.md / project configs? Or left as an opt-in reference? **Decision: opt-in reference only.**

5. **Harvester message filtering.** Claude Code JSONL includes tool_use and tool_result blocks that can be huge (full file contents, command outputs). The harvester should strip/summarize these. **Decision: keep tool name + one-line summary.**

6. **OpenCode part ordering.** Parts lack an explicit order field. Need to sort by ID prefix (timestamp-encoded) or by type semantics (step-start -> content -> step-finish).

7. **session_diff data.** OpenCode stores full before/after file content per session. Potentially useful signal for the summarizer but very large. **Decision: skip for POC, add later as optional enrichment.**

---

## 14. Success Criteria

The PoC is successful if:

- [ ] Running `engram digest` produces a useful daily journal from real OpenCode sessions
- [ ] Multiple runs per day append without duplicates
- [ ] HCS commits create a verifiable chain of journal entries
- [ ] `engram verify` detects when a journal file has been tampered with
- [ ] `rolling-context.md` gives a useful "state of the world" across projects
- [ ] The whole thing runs from cron without intervention
- [ ] The portfolio repo demonstrates real hashgraph integration, not just a wrapper

---

*End of specification.*
