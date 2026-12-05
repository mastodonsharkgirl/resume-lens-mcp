import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { FilePolicy } from './types.js';
import { LensError } from './validation.js';

export function generateConfig(client: string, policy: FilePolicy): string {
  const entry = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
  const args = [entry, 'serve', ...policy.allowedRoots.flatMap(root => ['--allow-root', path.resolve(root)]), '--export-root', path.resolve(policy.exportRoot)];
  const config = { command: process.execPath, args };
  if (client === 'claude' || client === 'generic') return JSON.stringify({ mcpServers: { 'resume-lens': config } }, null, 2);
  if (client === 'codex') return `[mcp_servers.resume-lens]\ncommand = ${JSON.stringify(config.command)}\nargs = ${JSON.stringify(args)}\nstartup_timeout_sec = 30\ntool_timeout_sec = 60\n`;
  if (client === 'hermes') return `mcp_servers:\n  resume-lens:\n    command: ${JSON.stringify(config.command)}\n    args: ${JSON.stringify(args)}\n    timeout: 60\n`;
  throw new LensError('INVALID_CLIENT', 'Choose codex, claude, hermes or generic.');
}
