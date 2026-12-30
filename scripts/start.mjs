import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runNpm(args, label) {
  console.log(`[GitSee] ${label}...`);
  const result = spawnSync(npmCmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) {
    console.error(`[GitSee] Failed to run "${npmCmd} ${args.join(' ')}":`, result.error.message);
    process.exit(1);
  }
  if (typeof result.status === 'number' && result.status !== 0) {
    process.exit(result.status);
  }
}

const hasRuntimeDeps =
  existsSync(path.join(rootDir, 'node_modules', 'ws')) &&
  existsSync(path.join(rootDir, 'node_modules', 'qrcode'));

if (!hasRuntimeDeps) {
  runNpm(['install'], 'Installing dependencies');
}

const hasBuild =
  existsSync(path.join(rootDir, 'dist', 'index.html')) &&
  existsSync(path.join(rootDir, 'dist-server', 'index.js'));

if (!hasBuild) {
  runNpm(['run', 'build'], 'Building GitSee');
}

const serverEntry = path.join(rootDir, 'dist-server', 'index.js');
await import(pathToFileURL(serverEntry).href);
