import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { sha256 } from '../lib/hash.js';
import { JOURNAL_DIR } from '../lib/paths.js';
import type { JournalEntry } from '../types.js';

function journalFilePath(date: string, dir: string): string {
  return join(dir, `${date}.md`);
}

export async function appendToJournal(
  date: string,
  content: string,
  metadata: {
    runTimestamp: string;
    sessionsProcessed: number;
    tools: string[];
    projects: string[];
  },
  journalDir: string = JOURNAL_DIR,
): Promise<JournalEntry> {
  await mkdir(journalDir, { recursive: true });

  const filePath = journalFilePath(date, journalDir);
  const hash = sha256(content);

  const metaComment = `<!-- engram digest | run: ${metadata.runTimestamp} | hash: ${hash} -->`;

  let existing = '';
  if (existsSync(filePath)) {
    existing = await readFile(filePath, 'utf-8');
  }

  let output: string;
  if (!existing) {
    output = `# ${date}\n\n${metaComment}\n\n${content}\n`;
  } else {
    const trimmed = existing.trimEnd();
    output = `${trimmed}\n\n---\n\n${metaComment}\n\n${content}\n`;
  }

  await writeFile(filePath, output);

  return {
    content,
    date,
    runTimestamp: metadata.runTimestamp,
    hash,
    sessionsProcessed: metadata.sessionsProcessed,
    tools: metadata.tools,
    projects: metadata.projects,
  };
}

export async function readJournal(
  date: string,
  journalDir: string = JOURNAL_DIR,
): Promise<string | null> {
  const filePath = journalFilePath(date, journalDir);
  if (!existsSync(filePath)) return null;
  return readFile(filePath, 'utf-8');
}
