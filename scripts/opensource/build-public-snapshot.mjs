#!/usr/bin/env node
// Build a clean, publishable source snapshot from the working tree. The snapshot contains tracked
// and untracked non-ignored files while omitting internal operations/audit records, locally
// quarantined Skills, and production-only infrastructure scripts.
//
// Usage:
//   node scripts/opensource/build-public-snapshot.mjs --check
//   node scripts/opensource/build-public-snapshot.mjs --output D:\Soma-Releases\opensource\soma-open-source-20261231

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..', '..')
const args = process.argv.slice(2)
const check = args.includes('--check')
const outputIndex = args.indexOf('--output')
const outputArgument = outputIndex >= 0 ? args[outputIndex + 1] : undefined
if (!check && !outputArgument) {
  console.error('Usage: --check or --output <directory>')
  process.exit(2)
}
const outputRoot = outputArgument ? path.resolve(outputArgument) : undefined

const excludedPrefixes = [
  '.artifacts/',
  '.scratch/',
  '$DATA/',
  '.open-science-test-runtime/',
  '.visual-qa/',
  '.worktrees/',
  'dist/',
  'dist-internal/',
  'dist-release-',
  'dist-store/',
  'docs/audit/',
  'docs/design/',
  'docs/marketing/',
  'docs/operations/',
  'docs/store/',
  'node_modules/',
  'out/',
  'resources/cases/',
  'resources/skill-audit-evidence/',
  'resources/skill-quarantine/',
  'scripts/ops/',
  'store/',
  'test-results/',
  'tmp/',
  'work/'
]
const excludedFiles = new Set([
  'scripts/configure-soma-nginx-server-tokens.sh',
  'scripts/harden-soma-opsctl-sudo.sh',
  'scripts/harden-soma-origin-ssh.sh',
  'scripts/soma-opsctl.sh'
])
const isExcluded = (file) =>
  excludedFiles.has(file) || excludedPrefixes.some((prefix) => file.startsWith(prefix))

const git = (arguments_) =>
  execFileSync('git', ['-C', root, ...arguments_], {
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024
  })
const listFiles = () => {
  const tracked = git(['ls-files', '-z']).split('\0')
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0')
  return [...new Set([...tracked, ...untracked])].filter(Boolean).filter((file) => !isExcluded(file)).sort()
}
const files = listFiles()
const requiredFiles = [
  'LICENSE',
  'NOTICE',
  'THIRD_PARTY_NOTICES.md',
  'docs/open-source/LICENSE_SCOPE.md',
  'docs/open-source/SELF_HOSTING.md',
  'docs/open-source/skill-license-decisions-20261231.csv',
  'scripts/opensource/align-cloud-skill-license-metadata.mjs',
  'scripts/opensource/relicense-soma-owned-skills.mjs',
  'scripts/opensource/generate-third-party-notices.mjs'
]
for (const file of requiredFiles) {
  if (!files.includes(file)) throw new Error(`Public snapshot is missing required file: ${file}`)
}

// These files contain synthetic test credentials or redaction patterns. Any other file matching a
// high-confidence credential pattern fails the check until reviewed.
const syntheticCredentialFiles = new Set([
  'e2e/provider-connection-validation.spec.ts',
  'e2e/source-preview-storage.spec.ts',
  'packages/diagnostics/src/logger.test.ts',
  'packages/diagnostics/src/startup-error.test.ts',
  'scripts/soma-agent-windows-certification.mjs',
  'services/soma-ops/.env.example',
  'services/soma-ops/README.md',
  'services/soma-ops/deploy/README.md',
  'services/soma-ops/deploy/docker-compose.production-g4.yml',
  'services/soma-ops/docker-compose.yml',
  'services/soma-ops/test/support/test-app.ts',
  'services/soma-ops/test/unit/config.test.ts',
  'services/soma-ops/test/unit/ops-alerting.test.ts',
  'src/main/acp/runtime-events.test.ts',
  'src/main/memory/service.test.ts',
  'src/main/notebook/trust-bundle.test.ts',
  'src/main/runtime-network-node.integration.test.ts',
  'src/main/session-diagnostics/collector.test.ts',
  'src/main/session-diagnostics/notebook.test.ts',
  'src/main/session-diagnostics/projection.test.ts',
  'src/main/soma-cases/case-archive.test.ts',
  'src/main/web-service/artifact-download.integration.test.ts',
  'src/renderer/src/lib/diagnostic-redaction.test.ts',
  'src/renderer/src/lib/diagnostic-redaction.ts',
  'src/shared/session-persistence.test.ts'
])
const secretPatterns = [
  ['private-key-block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/g],
  ['aws-access-key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['github-token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/g],
  ['openai-or-anthropic-key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/g],
  ['slack-token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
  ['url-credentials', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s/@]+:[^@\s/]+@/g],
  ['bearer-token', /\bBearer\s+[A-Za-z0-9._~+/-]{24,}=*/g]
]
// These markers identify Soma's private production operation. The public snapshot must not contain
// them. Public product domains and already-public legal contact information are not included here.
const productionPatterns = [
  ['production-ip', /\b(?:106\.54\.2\.9|43\.156\.72\.130)\b/g],
  ['ops-user', /\bsomaops\b/g],
  ['ops-agent-file', /ops-agent\.json/g],
  ['production-release-path', /\/var\/www\/soma-release/g],
  ['local-user-path', /(?:C:\\Users\\m\\|D:\\Documents\\ChatGPT\\)/g]
]
const skipExtensions = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.woff',
  '.woff2',
  '.ttf',
  '.eot',
  '.pdf',
  '.zip',
  '.gz',
  '.tgz',
  '.tar',
  '.7z',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.node',
  '.bin',
  '.wasm',
  '.mp3',
  '.mp4',
  '.mov'
])
const readFileSafe = (file) => {
  const extension = path.extname(file).toLowerCase()
  if (skipExtensions.has(extension)) return undefined
  const stat = fs.statSync(path.join(root, file))
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return undefined
  const text = fs.readFileSync(path.join(root, file), 'utf8')
  return text.includes('\u0000') ? undefined : text
}
const sensitivePath = (file) => {
  const base = path.basename(file)
  return (
    (/^\.env(?:\.|$)/u.test(base) && !/^\.env\.(?:example|sample)$/u.test(base)) ||
    /\.(?:pem|key|p12|pfx|jks|keystore)$/iu.test(base) ||
    /^id_(?:rsa|dsa|ecdsa|ed25519)$/u.test(base)
  )
}

const findings = []
for (const file of files) {
  if (sensitivePath(file)) findings.push({ file, category: 'sensitive-filename' })
  const text = readFileSafe(file)
  if (text === undefined) continue
  for (const [category, pattern] of secretPatterns) {
    pattern.lastIndex = 0
    if (pattern.test(text) && !syntheticCredentialFiles.has(file)) {
      findings.push({ file, category })
    }
  }
  for (const [category, pattern] of productionPatterns) {
    pattern.lastIndex = 0
    if (pattern.test(text)) findings.push({ file, category })
  }
}

if (findings.length > 0) {
  console.error(`Public snapshot check failed with ${findings.length} finding(s):`)
  for (const finding of findings.slice(0, 100)) console.error(`  ${finding.category}: ${finding.file}`)
  process.exitCode = 1
} else if (check) {
  console.log(
    `Public snapshot check passed: ${files.length} files, no production markers, no unreviewed credential patterns.`
  )
}

if (!check) {
  if (!outputRoot) throw new Error('Missing --output directory')
  if (fs.existsSync(outputRoot)) {
    throw new Error(`Refusing to overwrite an existing snapshot directory: ${outputRoot}`)
  }
  fs.mkdirSync(outputRoot, { recursive: true })
  for (const file of files) {
    const destination = path.join(outputRoot, file)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.copyFileSync(path.join(root, file), destination)
  }
  const entries = files.map((file) => {
    const data = fs.readFileSync(path.join(outputRoot, file))
    return {
      path: file,
      bytes: data.length,
      sha256: createHash('sha256').update(data).digest('hex')
    }
  })
  const manifest = {
    schema: 'soma-public-source-snapshot/v1',
    generatedAt: new Date().toISOString(),
    baseCommit: git(['rev-parse', 'HEAD']).trim(),
    workingTreeDirty: git(['status', '--porcelain']).trim().length > 0,
    fileCount: entries.length,
    totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    licenseDecision: 'docs/open-source/skill-license-decisions-20261231.csv',
    files: entries
  }
  fs.writeFileSync(
    path.join(outputRoot, 'PUBLIC_SNAPSHOT_MANIFEST.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  )
  const checksumEntries = [
    ...entries,
    {
      path: 'PUBLIC_SNAPSHOT_MANIFEST.json',
      bytes: fs.statSync(path.join(outputRoot, 'PUBLIC_SNAPSHOT_MANIFEST.json')).size,
      sha256: createHash('sha256')
        .update(fs.readFileSync(path.join(outputRoot, 'PUBLIC_SNAPSHOT_MANIFEST.json')))
        .digest('hex')
    }
  ]
  fs.writeFileSync(
    path.join(outputRoot, 'SHA256SUMS.txt'),
    `${checksumEntries.map((entry) => `${entry.sha256}  ${entry.path}`).join('\n')}\n`,
    'utf8'
  )
  console.log(
    `Wrote public source snapshot: ${files.length} files, ${(manifest.totalBytes / 1024 / 1024).toFixed(1)} MiB at ${outputRoot}`
  )
  console.log(`Manifest: ${path.join(outputRoot, 'PUBLIC_SNAPSHOT_MANIFEST.json')}`)
}
