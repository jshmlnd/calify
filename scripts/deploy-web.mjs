// npm run deploy:web [-- --dry-run]: build the app and publish it to play.calify.zjkm.tech.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const env = loadEnv('production', root, 'VITE_')
// Without these the build still works but sign-in silently disappears, so never publish that.
const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'].filter(k => !env[k])
if (missing.length) { console.error(`Missing in .env: ${missing.join(', ')}`); process.exit(1) }

const run = args => {
  const r = spawnSync('npx', args, { cwd: root, stdio: 'inherit', shell: true })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
run(['vite', 'build'])
run(['wrangler', 'deploy', '-c', 'web/wrangler.toml', ...process.argv.slice(2).filter(a => a === '--dry-run')])
