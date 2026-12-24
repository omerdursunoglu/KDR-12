import { spawn } from 'node:child_process';

const wsProc = spawn(process.execPath, ['server/index.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, MODE: 'dev-ws', DISABLE_HTTPS: '1', PORT: '4174' },
});

const viteProc = spawn('npx', ['vite'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

function cleanup() {
  wsProc.kill('SIGTERM');
  viteProc.kill('SIGTERM');
  process.exit(0);
}

process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
viteProc.on('exit', () => cleanup());
