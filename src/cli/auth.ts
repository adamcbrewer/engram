import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Command } from 'commander';
import chalk from 'chalk';
import {
  getAuthorizeURL,
  exchangeCode,
  saveTokens,
  loadTokens,
  clearTokens,
} from '../auth/oauth.js';
import { detectAuthMethod } from '../auth/client.js';

async function prompt(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

export const authCommand = new Command('auth').description(
  'Manage authentication for Claude API',
);

authCommand
  .command('login')
  .description('Sign in with your Claude Pro/Max subscription')
  .action(async () => {
    const existing = await loadTokens();
    if (existing) {
      const expired = existing.expiresAt < Date.now();
      if (!expired) {
        console.log(chalk.yellow('Already authenticated via OAuth.'));
        console.log(chalk.dim('Run "engram auth logout" first to re-authenticate.'));
        return;
      }
      console.log(chalk.dim('Previous session expired. Re-authenticating...'));
    }

    const { url, verifier } = getAuthorizeURL();

    console.log(chalk.bold('\nSign in with your Anthropic account:\n'));
    console.log(`  ${chalk.cyan(url)}\n`);
    console.log('Open the URL above, authorize, and paste the code below.\n');

    const code = await prompt('Authorization code: ');
    if (!code.trim()) {
      console.log(chalk.red('No code provided. Aborting.'));
      return;
    }

    try {
      const tokens = await exchangeCode(code.trim(), verifier);
      await saveTokens(tokens);
      console.log(chalk.green('\nAuthenticated successfully.'));
      console.log(
        chalk.dim('Token stored in ~/.engram/auth.json (file permissions: 600)'),
      );
    } catch (err) {
      console.error(
        chalk.red('\nAuthentication failed:'),
        err instanceof Error ? err.message : err,
      );
    }
  });

authCommand
  .command('status')
  .description('Show current authentication status')
  .action(async () => {
    const method = await detectAuthMethod();

    if (!method) {
      console.log(chalk.yellow('Not authenticated.'));
      console.log(chalk.dim('\nOptions:'));
      console.log('  engram auth login       Sign in with Claude Pro/Max');
      console.log('  ANTHROPIC_API_KEY=...   Use an API key');
      return;
    }

    if (method === 'oauth') {
      const tokens = await loadTokens();
      const expired = tokens && tokens.expiresAt < Date.now();
      const expiresIn = tokens ? Math.round((tokens.expiresAt - Date.now()) / 60_000) : 0;

      console.log(chalk.bold('Auth: ') + chalk.green('OAuth (Claude subscription)'));
      if (expired) {
        console.log(chalk.yellow('  Token expired — will auto-refresh on next use'));
      } else {
        console.log(chalk.dim(`  Token expires in ${expiresIn} minutes`));
      }
    } else {
      console.log(chalk.bold('Auth: ') + chalk.green('API key'));
      console.log(chalk.dim('  Via ANTHROPIC_API_KEY environment variable'));
    }
  });

authCommand
  .command('logout')
  .description('Remove stored OAuth tokens')
  .action(async () => {
    await clearTokens();
    console.log(chalk.green('Logged out. OAuth tokens removed.'));
  });
