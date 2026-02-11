import { homedir } from 'node:os';
import { join } from 'node:path';

export const ENGRAM_DIR = join(homedir(), '.engram');
export const CONFIG_PATH = join(ENGRAM_DIR, 'config.json');
export const BOOKMARK_PATH = join(ENGRAM_DIR, 'bookmark.json');
export const JOURNAL_DIR = join(ENGRAM_DIR, 'journal');
export const SNAPSHOTS_DIR = join(ENGRAM_DIR, 'snapshots');
export const ROLLING_CONTEXT_PATH = join(ENGRAM_DIR, 'rolling-context.md');

export const OPENCODE_STORAGE_PATH = join(
  homedir(),
  '.local',
  'share',
  'opencode',
  'storage',
);
