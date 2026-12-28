import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src', 'server'];

function collectTests(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTests(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      out.push(full);
    }
  }
  return out;
}

const files = ROOTS.flatMap((root) => collectTests(root)).sort();

if (files.length === 0) {
  console.error('No *.test.ts files discovered under src/ or server/.');
  process.exit(1);
}

console.log(`Discovered ${files.length} test files:`);
for (const file of files) {
  console.log(`  - ${file}`);
}

// Run the tsx CLI with node directly so paths with spaces work on Windows
// without a shell.
const tsxCli = path.resolve('node_modules', 'tsx', 'dist', 'cli.mjs');
const runnerArgs = fs.existsSync(tsxCli) ? [tsxCli, '--test', ...files] : ['--test', ...files];
const runner = fs.existsSync(tsxCli) ? process.execPath : 'tsx';

const result = spawnSync(runner, runnerArgs, {
  stdio: 'inherit',
});

process.exit(result.status ?? 1);
