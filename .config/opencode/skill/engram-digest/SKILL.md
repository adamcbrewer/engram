---
name: engram-digest
description: Run the engram digest pipeline to harvest AI coding sessions, summarize them via Claude API, and append entries to the daily journal. Use when the user asks to "run digest", "harvest sessions", "process sessions", or "update the journal with new sessions".
metadata:
  version: '1.0.0'
---

# engram digest

Runs the full engram pipeline: harvest -> summarize -> journal -> advance bookmark.

## Command

```bash
pnpm dev digest
```

### Options

| Flag        | Description                                                    |
| ----------- | -------------------------------------------------------------- |
| `--dry-run` | List sessions that would be processed without writing anything |

## What It Does

1. Loads config from `~/.engram/config.json`
2. Loads bookmark state from `~/.engram/bookmark.json`
3. For each enabled harvester: detects availability, harvests new sessions since the last watermark
4. Filters out already-processed sessions
5. Groups sessions by date
6. Summarizes each group via Claude API
7. Appends summaries to `~/.engram/journal/YYYY-MM-DD.md`
8. Advances the bookmark watermark and saves

## Prerequisites

- `engram init` must have been run (creates `~/.engram/` and config)
- Authentication configured: either OAuth (`engram auth login`) or `ANTHROPIC_API_KEY` env var

## Dry Run

Use `--dry-run` to preview which sessions would be harvested without making any changes:

```bash
pnpm dev digest --dry-run
```

## Troubleshooting

- **"Not initialized"** — run `pnpm dev init` first
- **Auth errors** — check `pnpm dev auth status` or set `ANTHROPIC_API_KEY`
- **No new sessions** — bookmark watermark is already past all available sessions; check `pnpm dev status`
