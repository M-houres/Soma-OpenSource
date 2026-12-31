import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateSecurityTxt } from './lib/security-txt.mjs'

const websiteRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const targets = [
  join(websiteRoot, '.well-known', 'security.txt'),
  join(websiteRoot, 'security.txt')
]

if (targets.every((target) => !existsSync(target))) {
  console.log('[security.txt] not published: no operator security contact is configured yet.')
  process.exit(0)
}

for (const target of targets) {
  if (!existsSync(target)) {
    console.error('[security.txt] missing: ' + target)
    process.exit(1)
  }
  const result = validateSecurityTxt(readFileSync(target, 'utf8'))
  if (!result.ok) {
    console.error('[security.txt] invalid: ' + target)
    for (const error of result.errors) console.error('  - ' + error)
    process.exit(1)
  }
  console.log('[security.txt] valid: ' + result.contacts.join(', '))
  console.log('[security.txt] expires: ' + result.expires)
}
