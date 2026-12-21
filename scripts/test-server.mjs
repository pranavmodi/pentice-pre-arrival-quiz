import { spawn } from 'node:child_process'
const child = spawn(
  process.execPath,
  ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3171'],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      GEMINI_API_KEY: '',
      HARBOR_RULES_URL: '',
      PINE_RULES_URL: '',
      DATABASE_PATH: ':memory:',
      PORT: '3171',
    },
  },
)
child.on('exit', (code) => process.exit(code ?? 1))
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal))
