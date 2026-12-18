import { spawn, spawnSync } from 'node:child_process';

const dockerCheck = spawnSync('docker', ['compose', 'version'], {
  stdio: 'ignore',
  shell: process.platform === 'win32',
});

if (dockerCheck.status === 0) {
  console.log('[ttps] Starting PostgreSQL (PostGIS) and Redis via Docker Compose...');
  const up = spawnSync('docker', ['compose', 'up', '-d'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (up.status !== 0) {
    process.exit(up.status ?? 1);
  }
} else {
  console.warn(
    '[ttps] Docker Compose is not available on this host. Skipping container startup and starting apps via `pnpm dev`.'
  );
}

const pnpmCmd = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const child = spawn(pnpmCmd, ['dev'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
