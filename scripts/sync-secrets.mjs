import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const workerDir = resolve(rootDir, 'apps/worker');
const devVarsPath = resolve(workerDir, '.dev.vars');

function loadEnvFile(filePath) {
  const vars = {};
  if (!existsSync(filePath)) {
    return vars;
  }
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) {
      vars[key] = value;
    }
  }
  return vars;
}

const fileVars = loadEnvFile(devVarsPath);

function syncSecret(name, required) {
  const value = process.env[name] ?? fileVars[name] ?? '';
  if (!value) {
    if (required) {
      console.error(`Error: required secret '${name}' is not set.`);
      process.exit(1);
    }
    console.log(`Skipping optional secret '${name}' (not set).`);
    return;
  }

  console.log(`Syncing secret '${name}' to Cloudflare Worker...`);
  const result = spawnSync(
    'pnpm',
    ['--dir', workerDir, 'exec', 'wrangler', 'secret', 'put', name],
    {
      cwd: rootDir,
      input: value,
      stdio: ['pipe', 'inherit', 'inherit'],
      shell: process.platform === 'win32',
    },
  );
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

syncSecret('DISCORD_PUBLIC_KEY', true);
syncSecret('DISCORD_BOT_TOKEN', false);
syncSecret('DISCORD_APPLICATION_ID', false);
syncSecret('SENTRY_DSN', false);

console.log('==> Secret sync complete.');
