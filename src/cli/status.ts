import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync } from 'node:fs';
import { ensureInitialized, loadConfig } from '../lib/config.js';
import { loadBookmark } from '../lib/bookmark.js';
import { createOpenCodeHarvester } from '../harvesters/opencode.js';
import { ENGRAM_DIR, CONFIG_PATH, BOOKMARK_PATH } from '../lib/paths.js';
import { detectAuthMethod } from '../auth/client.js';

export const statusCommand = new Command('status')
  .description('Show engram state — last run, bookmark, harvesters')
  .action(async () => {
    if (!existsSync(CONFIG_PATH)) {
      console.log(chalk.yellow('engram not initialized. Run "engram init" first.'));
      return;
    }

    const config = await loadConfig();
    const bookmark = await loadBookmark();

    console.log(chalk.bold('engram status\n'));
    console.log(`  Data dir:  ${ENGRAM_DIR}`);
    console.log(`  Config:    ${CONFIG_PATH}`);
    console.log(`  Bookmark:  ${BOOKMARK_PATH}`);
    console.log(
      `  Last run:  ${bookmark.lastRun === new Date(0).toISOString() ? chalk.dim('never') : bookmark.lastRun}`,
    );
    console.log(`  Network:   ${config.network}`);
    console.log(`  Topic:     ${config.topicId ?? chalk.dim('not created')}`);

    console.log(chalk.bold('\nHarvesters:'));

    for (const [name, harvConfig] of Object.entries(config.harvesters)) {
      const enabled = harvConfig.enabled ? chalk.green('enabled') : chalk.dim('disabled');
      const watermark = bookmark.harvesters[name]?.highWatermark ?? chalk.dim('none');
      const sessionCount = Object.keys(
        bookmark.harvesters[name]?.processedSessions ?? {},
      ).length;

      let detected = '';
      if (name === 'opencode' && harvConfig.enabled) {
        const h = createOpenCodeHarvester(undefined, config.subagentMode);
        detected = (await h.detect())
          ? chalk.green(' (detected)')
          : chalk.yellow(' (not found)');
      }

      console.log(`  ${name}: ${enabled}${detected}`);
      console.log(`    Watermark: ${watermark}`);
      console.log(`    Sessions:  ${sessionCount}`);
    }

    console.log(`\n  Subagent mode: ${config.subagentMode}`);

    const authMethod = await detectAuthMethod();
    console.log(
      `  Auth:          ${authMethod === 'oauth' ? chalk.green('OAuth (subscription)') : authMethod === 'api-key' ? chalk.green('API key') : chalk.yellow('not configured')}`,
    );
  });
