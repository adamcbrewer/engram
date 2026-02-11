import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { ConfigSchema, type Config } from '../types.js';
import { CONFIG_PATH, ENGRAM_DIR, JOURNAL_DIR, SNAPSHOTS_DIR } from './paths.js';

const DEFAULT_CONFIG: Config = {
  version: 1,
  network: 'local',
  summarizer: {
    model: 'claude-sonnet-4-20250514',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
  },
  context: {
    windowDays: 7,
  },
  harvesters: {
    opencode: {
      enabled: true,
      path: '~/.local/share/opencode/storage',
    },
    'claude-code': {
      enabled: false,
      path: '~/.claude/projects',
    },
  },
  subagentMode: 'flag',
};

export async function initConfig(): Promise<Config> {
  await mkdir(ENGRAM_DIR, { recursive: true });
  await mkdir(JOURNAL_DIR, { recursive: true });
  await mkdir(SNAPSHOTS_DIR, { recursive: true });

  if (existsSync(CONFIG_PATH)) {
    return loadConfig();
  }

  await writeFile(CONFIG_PATH, JSON.stringify(DEFAULT_CONFIG, null, 2) + '\n');
  return DEFAULT_CONFIG;
}

export async function loadConfig(): Promise<Config> {
  if (!existsSync(CONFIG_PATH)) {
    throw new Error(
      `Config not found at ${CONFIG_PATH}. Run "engram init" first.`,
    );
  }

  const raw = await readFile(CONFIG_PATH, 'utf-8');
  const parsed = JSON.parse(raw);
  return ConfigSchema.parse(parsed);
}

export async function ensureInitialized(): Promise<void> {
  if (!existsSync(CONFIG_PATH)) {
    throw new Error(
      `engram not initialized. Run "engram init" first.`,
    );
  }
}
