import { Command } from 'commander';
import chalk from 'chalk';
import { initConfig } from '../lib/config.js';
import { createOpenCodeHarvester } from '../harvesters/opencode.js';
import { ENGRAM_DIR } from '../lib/paths.js';

export const initCommand = new Command('init')
  .description('Initialize engram — create config, directories, detect harvesters')
  .action(async () => {
    const config = await initConfig();
    console.log(chalk.green('Initialized engram at'), ENGRAM_DIR);

    const harvester = createOpenCodeHarvester(undefined, config.subagentMode);
    const detected = await harvester.detect();
    console.log(
      `  OpenCode: ${detected ? chalk.green('detected') : chalk.yellow('not found')}`,
    );

    console.log(chalk.dim('\nEdit ~/.engram/config.json to configure harvesters.'));
  });
