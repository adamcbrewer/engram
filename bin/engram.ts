#!/usr/bin/env node

import { Command } from 'commander';
import { initCommand } from '../src/cli/init.js';
import { digestCommand } from '../src/cli/digest.js';
import { journalCommand } from '../src/cli/journal.js';
import { statusCommand } from '../src/cli/status.js';
import { authCommand } from '../src/cli/auth.js';

const program = new Command()
  .name('engram')
  .description('Daily work journal that harvests AI coding sessions and summarizes them')
  .version('0.2.0');

program.addCommand(initCommand);
program.addCommand(digestCommand);
program.addCommand(journalCommand);
program.addCommand(statusCommand);
program.addCommand(authCommand);

program.parse();
