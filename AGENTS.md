# engram — Agent Context

> This file provides context for AI coding agents working on this project.
> Updated per-phase as implementation progresses.

## What Is engram?

A daily work journal that harvests coding session history from AI tools (OpenCode, Claude Code, etc.), summarizes them via Claude API, and maintains a content-hashed, append-only journal with git-backed integrity.

Pipeline: `harvest -> summarize -> journal -> advance bookmark`

## Project Setup

- **Runtime:** Node.js 24.x, TypeScript 5.x, ESM (`"type": "module"`)
- **Package manager:** pnpm
- **Test runner:** Vitest
- **CLI framework:** Commander
- **Dev runner:** tsx

## Directory Structure

```
src/
  auth/             # OAuth (PKCE) + API key authentication
  cli/              # Commander command definitions
  harvesters/       # Pluggable harvester modules (one per AI tool)
  summarizer/       # Claude API summarization
  journal/          # Journal file writer
  lib/              # Shared utilities (config, bookmark, hashing)
  types.ts          # Core interfaces and type definitions
bin/
  engram.ts         # CLI entry point
```

## Data Directory

All runtime data lives in `~/.engram/`:

```
~/.engram/
  config.json         # Harvester config, summarizer settings
  auth.json           # OAuth tokens (permissions 600, auto-refreshing)
  bookmark.json       # High-water marks per harvester (dedup state)
  journal/            # Daily markdown files (append-only)
    YYYY-MM-DD.md
  rolling-context.md  # Agent-consumable work state (Phase 3)
  snapshots/          # Content-addressed gzipped entry backups
```

~/.engram/
config.json # Harvester config, summarizer settings
bookmark.json # High-water marks per harvester (dedup state)
journal/ # Daily markdown files (append-only)
YYYY-MM-DD.md
rolling-context.md # Agent-consumable work state (Phase 2)
snapshots/ # Content-addressed gzipped entry backups

````

## Conventions

- **No comments** unless code clarity is insufficient or explaining non-standard solutions
- **PascalCase** for components/classes, **camelCase** for utils/hooks/files
- **Strict typing** — no implicit `any` unless type cannot be reasonably inferred
- Follow existing patterns in similar files before creating new ones
- Error handling style: match what's already in the codebase

## Key Interfaces

### Harvester (pluggable)

```typescript
interface Harvester {
  name: string;
  detect(): Promise<boolean>;
  harvest(since: string): Promise<HarvestedSession[]>;
}
````

Every AI tool harvester implements this. Adding a new tool = implementing this interface + registering in config.

### HarvestedSession

```typescript
interface HarvestedSession {
  id: string;
  tool: string;
  project: string;
  startTime: string; // ISO 8601
  endTime: string;
  messages: HarvestedMessage[];
  isSubagent?: boolean;
  parentSessionId?: string;
  tokenUsage?: { input: number; output: number };
}
```

### Subagent Handling

Configurable via `config.json` → `subagentMode`: `'flag' | 'inline' | 'skip'`

- **flag:** harvest as separate session with `isSubagent: true`
- **inline:** merge subagent messages into parent session
- **skip:** ignore subagent sessions entirely

---

## Phase 1 — Core Pipeline (Current)

### What's Built

- OAuth authentication — PKCE flow against claude.ai, auto-refresh, token storage (600 perms)
- API key fallback — via `ANTHROPIC_API_KEY` env var
- OpenCode harvester — reads from `~/.local/share/opencode/storage/`
- Claude API summarizer — structured journal entries from raw sessions
- Journal writer — append-only daily markdown
- Bookmark manager — atomic writes, crash-safe dedup
- CLI: `init`, `digest`, `digest --dry-run`, `journal`, `status`, `auth login/status/logout`

### Authentication

Two methods, checked in order:

1. **OAuth** — tokens in `~/.engram/auth.json`, created via `engram auth login`
2. **API key** — `ANTHROPIC_API_KEY` env var

OAuth uses the same PKCE flow as `opencode-anthropic-auth`. The client injects `Authorization: Bearer` headers and required beta flags for subscription-based API access. See `src/auth/` for implementation.

### OpenCode Storage Format

The harvester reads a 3-level hierarchy:

1. **Sessions:** `storage/session/{projectID}/{sessionID}.json` — metadata + timestamps
2. **Messages:** `storage/message/{sessionID}/{messageID}.json` — metadata envelopes (no content)
3. **Parts:** `storage/part/{messageID}/{partID}.json` — actual content

Part types to harvest: `text`, `tool`
Part types to skip: `step-start`, `step-finish`, `reasoning`, `file`, `patch`

Project names resolved via `storage/project/{projectID}.json` → `worktree` field.

Timestamps are **Unix milliseconds** everywhere in OpenCode.

### Bookmark Schema

```json
{
  "lastRun": "ISO 8601",
  "harvesters": {
    "opencode": {
      "processedSessions": { "sessionId": "ISO timestamp" },
      "highWatermark": "ISO timestamp"
    }
  }
}
```

Updated **after** successful journal write. Atomic write via temp file + rename.

### How to Test

```bash
pnpm test              # run all tests
pnpm test -- --watch   # watch mode
```

Tests use fixture data in `src/__fixtures__/` — sample OpenCode session/message/part JSONs.

### OpenCode Skills

Skills live in `.config/opencode/skill/` and provide guided workflows for common engram operations. Keep these in sync with CLI changes.

| Skill            | Command                                  | Description                                            |
| ---------------- | ---------------------------------------- | ------------------------------------------------------ |
| `engram-digest`  | `pnpm dev digest [--dry-run]`            | Run the full harvest -> summarize -> journal pipeline  |
| `engram-status`  | `pnpm dev status`                        | Show harvester state, bookmark watermarks, auth status |
| `engram-journal` | `pnpm dev journal [--date <YYYY-MM-DD>]` | Read a daily journal entry (defaults to today)         |

When CLI commands change (new flags, renamed commands, modified behavior), update both the skill `SKILL.md` files and this table.

### Not Yet Built (Future Phases)

- Rolling context generation (Phase 2)
- Cron automation (Phase 2)
- Claude Code harvester — interface exists, implementation deferred
- MCP server (Phase 3)
