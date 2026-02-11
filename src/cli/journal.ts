import { Command } from 'commander';
import chalk from 'chalk';
import { ensureInitialized } from '../lib/config.js';
import { readJournal } from '../journal/writer.js';

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export const journalCommand = new Command('journal')
  .description('Print journal entries')
  .option('--date <date>', 'Show journal for a specific date (YYYY-MM-DD)')
  .action(async (opts) => {
    await ensureInitialized();

    const date = opts.date ?? todayDate();
    const content = await readJournal(date);

    if (!content) {
      console.log(chalk.dim(`No journal entry for ${date}.`));
      return;
    }

    console.log(content);
  });
