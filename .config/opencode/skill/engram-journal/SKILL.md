---
name: engram-journal
description: Read and display journal entries from the engram daily journal. Use when the user asks to "show the journal", "read today's journal", "what did I work on", "show journal for date", or wants to review past work sessions.
metadata:
  version: '1.0.0'
---

# engram journal

Reads and displays a daily journal entry.

## Command

```bash
pnpm dev journal
```

### Options

| Flag                  | Description                                          |
| --------------------- | ---------------------------------------------------- |
| `--date <YYYY-MM-DD>` | Show journal for a specific date (defaults to today) |

## What It Does

1. Ensures engram is initialized
2. Reads the journal file at `~/.engram/journal/YYYY-MM-DD.md`
3. Prints the content to stdout, or "No journal entry" if none exists for that date

## Examples

```bash
# Today's journal
pnpm dev journal

# Specific date
pnpm dev journal --date 2026-02-10
```

## Journal Format

Journal files are append-only daily markdown files located at `~/.engram/journal/YYYY-MM-DD.md`. Each entry contains summarized coding session data produced by the `digest` command.

## Prerequisites

- `engram init` must have been run
- At least one `digest` run must have produced output for the requested date
