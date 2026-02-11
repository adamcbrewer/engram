---
name: engram-status
description: Check the current state of the engram system including harvester availability, bookmark watermarks, session counts, and authentication status. Use when the user asks to "check status", "show engram state", "what's the current status", or needs to diagnose pipeline issues.
metadata:
  version: '1.0.0'
---

# engram status

Displays the current state of the engram system at a glance.

## Command

```bash
pnpm dev status
```

No options or arguments.

## What It Reports

| Section        | Details                                                                  |
| -------------- | ------------------------------------------------------------------------ |
| Data directory | Path to `~/.engram/`                                                     |
| Config path    | Location of `config.json`                                                |
| Bookmark path  | Location of `bookmark.json`                                              |
| Last run       | Timestamp of last successful digest                                      |
| Harvesters     | For each: enabled/disabled, detected, watermark, processed session count |
| Subagent mode  | Current setting (`flag`, `inline`, or `skip`)                            |
| Auth status    | OAuth token status / API key presence / not configured                   |

## When to Use

- Before running `digest` to confirm harvesters are detected and auth is configured
- After running `digest` to verify the watermark advanced
- When diagnosing why sessions aren't being harvested
- To check authentication status without running `auth status` separately

## Prerequisites

- `engram init` must have been run (creates `~/.engram/` and config)
