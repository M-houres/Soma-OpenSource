// Verifies that every historical per-skill URL still resolves to the skill market.
// The public site stopped publishing skill-<slug>.html detail pages in 1.6.1; Nginx must
// answer those paths with a permanent redirect instead of a 404 or a stale page.
// The URL list is pinned in website/data/legacy-skill-pages.txt because the sitemap no
// longer contains detail pages. Regenerate that file from git history when needed.
// usage: node scripts/verify-soma-legacy-redirects.mjs [--base-url=...] [--limit=N]
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const argument = (name) => {
  const prefix = `--${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length)
}
const baseUrl = (argument('base-url') ?? 'https://soma.restin.top').replace(/\/+$/u, '')
const limit = Number(argument('limit') ?? '0')
const listPath = fileURLToPath(new URL('../website/data/legacy-skill-pages.txt', import.meta.url))

const skillUrls = readFileSync(listPath, 'utf8')
  .split(/\r?\n/u)
  .map((line) => line.trim())
  .filter(Boolean)
  .filter((url) => /\/skill-[A-Za-z0-9._-]+\.html$/u.test(url))
const sample = limit > 0 ? skillUrls.slice(0, limit) : skillUrls

const failures = []
let checked = 0
for (const url of sample) {
  const response = await fetch(url, { redirect: 'manual' })
  const location = response.headers.get('location')
  const path = new URL(url).pathname
  checked += 1
  if (
    response.status !== 301 ||
    !location ||
    new URL(location, baseUrl).pathname !== '/skills.html'
  ) {
    failures.push(
      `${path}: expected 301 -> /skills.html, received ${response.status} ${location ?? ''}`
    )
  }
}

console.log(
  JSON.stringify(
    {
      baseUrl,
      legacySkillUrls: skillUrls.length,
      checked,
      failures: failures.slice(0, 20),
      failureCount: failures.length,
      result: failures.length === 0 ? 'passed' : 'failed'
    },
    null,
    2
  )
)
if (failures.length > 0) process.exitCode = 1
