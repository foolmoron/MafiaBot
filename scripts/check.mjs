import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);

function checkNoManualTypeofObject() {
  const roots = ['packages', 'apps'];
  const violations = [];
  const pattern = /typeof\s+\w+\s*[!=]==\s*['"]object['"]/;

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.name.endsWith('.ts')) {
        const rel = relative(rootDir, fullPath).replaceAll('\\', '/');
        if (rel.startsWith('packages/utils/src/')) {
          continue;
        }
        const lines = readFileSync(fullPath, 'utf8').split('\n');
        lines.forEach((line, idx) => {
          if (pattern.test(line)) {
            violations.push(`${rel}:${idx + 1}: Use isObj()/hasProp() from @mafiabot/utils instead of manual typeof ... === 'object'`);
          }
        });
      }
    }
  }

  for (const r of roots) {
    walk(join(rootDir, r));
  }
  if (violations.length > 0) {
    console.error(violations.join('\n'));
    process.exit(1);
  }
}

function run(command, cmdArgs) {
  const result = spawnSync(command, cmdArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(`Failed to execute ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function getBuildArgs(passThroughArgs) {
  const hasFilter = passThroughArgs.some(
    (arg) => arg === '--filter' || arg.startsWith('--filter='),
  );
  if (!hasFilter) {
    // Build all workspace packages (Turbo-cached) so type-aware oxlint always has dist/*.d.ts
    return ['turbo', 'run', 'build'];
  }

  // Always build workspace libraries so root oxlint --type-aware can resolve dist/*.d.ts,
  // and forward non-exclusion filters (turbo's ^build handles dependencies automatically).
  const buildArgs = ['turbo', 'run', 'build', '--filter=./packages/*'];
  for (let i = 0; i < passThroughArgs.length; i += 1) {
    const arg = passThroughArgs[i];
    if (arg === '--affected') {
      continue;
    }
    if (arg.startsWith('--filter=')) {
      const target = arg.slice('--filter='.length);
      if (!target.startsWith('!')) {
        buildArgs.push(arg);
      }
      continue;
    }
    if (arg === '--filter' && i + 1 < passThroughArgs.length) {
      const target = passThroughArgs[i + 1];
      if (!target.startsWith('!')) {
        buildArgs.push('--filter', target);
      }
      i += 1;
      continue;
    }
    buildArgs.push(arg);
  }
  return buildArgs;
}

checkNoManualTypeofObject();
run('pnpm', ['format:check']);
run('pnpm', getBuildArgs(args));
run('pnpm', ['lint']);
run('pnpm', ['turbo', 'run', 'typecheck', 'test', ...args]);
