import { Command } from 'commander';
import chalk from 'chalk';
import { loadConfig, ensureInitialized } from '../lib/config.js';
import {
  loadBookmark,
  saveBookmark,
  getHarvesterWatermark,
  advanceBookmark,
} from '../lib/bookmark.js';
import { createOpenCodeHarvester } from '../harvesters/opencode.js';
import { summarize } from '../summarizer/summarizer.js';
import { appendToJournal } from '../journal/writer.js';
import type { Harvester, HarvestedSession } from '../types.js';

function sessionDate(session: HarvestedSession): string {
  return session.startTime.slice(0, 10);
}

export const digestCommand = new Command('digest')
  .description('Harvest new sessions, summarize, and append to journal')
  .option('--dry-run', 'Show what would be processed without writing')
  .action(async (opts) => {
    await ensureInitialized();
    const config = await loadConfig();
    const bookmark = await loadBookmark();

    const harvesters: Harvester[] = [];

    if (config.harvesters.opencode?.enabled) {
      harvesters.push(createOpenCodeHarvester(undefined, config.subagentMode));
    }

    if (harvesters.length === 0) {
      console.log(chalk.yellow('No harvesters enabled. Check config.json.'));
      return;
    }

    let allSessions: HarvestedSession[] = [];

    for (const harvester of harvesters) {
      const detected = await harvester.detect();
      if (!detected) {
        console.log(chalk.dim(`  ${harvester.name}: not detected, skipping`));
        continue;
      }

      const watermark = getHarvesterWatermark(bookmark, harvester.name);
      console.log(chalk.dim(`  ${harvester.name}: harvesting since ${watermark}`));

      const sessions = await harvester.harvest(watermark);

      const alreadyProcessed =
        bookmark.harvesters[harvester.name]?.processedSessions ?? {};
      const newSessions = sessions.filter((s) => !alreadyProcessed[s.id]);

      console.log(
        `  ${harvester.name}: ${chalk.bold(String(newSessions.length))} new session(s)`,
      );
      allSessions.push(...newSessions);
    }

    if (allSessions.length === 0) {
      console.log(chalk.dim('\nNothing new to process.'));
      return;
    }

    if (opts.dryRun) {
      console.log(chalk.yellow('\n--- Dry run ---'));
      for (const s of allSessions) {
        const subLabel = s.isSubagent ? chalk.dim(' (subagent)') : '';
        console.log(
          `  ${s.project} | ${s.startTime} - ${s.endTime} | ${s.messages.length} messages${subLabel}`,
        );
      }
      return;
    }

    const grouped = new Map<string, HarvestedSession[]>();
    for (const s of allSessions) {
      const date = sessionDate(s);
      const existing = grouped.get(date) ?? [];
      existing.push(s);
      grouped.set(date, existing);
    }

    const runTimestamp = new Date().toISOString();

    for (const [date, sessions] of grouped) {
      console.log(
        chalk.dim(`\nSummarizing ${sessions.length} session(s) for ${date}...`),
      );

      const { text: summary, usage } = await summarize(sessions, config);

      const tools = [...new Set(sessions.map((s) => s.tool))];
      const projects = [...new Set(sessions.map((s) => s.project))];

      const entry = await appendToJournal(date, summary, {
        runTimestamp,
        sessionsProcessed: sessions.length,
        tools,
        projects,
      });

      console.log(
        chalk.green(`  Wrote to journal/${date}.md`),
        chalk.dim(`(${entry.hash.slice(0, 20)}...)`),
        chalk.dim(
          `[${usage.input.toLocaleString()}in + ${usage.output.toLocaleString()}out tokens]`,
        ),
      );
    }

    let updatedBookmark = bookmark;
    for (const session of allSessions) {
      updatedBookmark = advanceBookmark(
        updatedBookmark,
        session.tool,
        session.id,
        session.endTime,
      );
    }
    await saveBookmark(updatedBookmark);

    console.log(chalk.green(`\nDone. Processed ${allSessions.length} session(s).`));
  });
