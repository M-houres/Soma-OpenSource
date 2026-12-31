import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const root = dirname(fileURLToPath(import.meta.url))
const repository = resolve(root, '../..')
const output = join(root, 'card.exe')
const require = createRequire(import.meta.url)
const { stampWindowsHelper } = require(join(repository, 'build/windows-helper-metadata.cjs'))

function findZig(env) {
  if (env.ZIG) return env.ZIG
  const lookup = spawnSync(process.platform === 'win32' ? 'where.exe' : 'which', ['zig'], {
    encoding: 'utf8',
    windowsHide: true
  })
  if (lookup.status === 0) {
    const installed = lookup.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean)
    if (installed) return installed
  }

  if (process.platform !== 'win32' || !env.LOCALAPPDATA) return undefined
  const packages = join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages')
  if (!existsSync(packages)) return undefined

  for (const entry of readdirSync(packages, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('zig.zig_')) continue
    const packageRoot = join(packages, entry.name)
    for (const child of readdirSync(packageRoot, { withFileTypes: true })) {
      if (!child.isDirectory()) continue
      const candidate = join(packageRoot, child.name, 'zig.exe')
      if (existsSync(candidate)) return candidate
    }
  }
  return undefined
}

// The installer card is the only UI a Soma user sees before the app exists, so it ships inside
// the installer instead of being downloaded later. Zig keeps the build reproducible on machines
// without Visual Studio; it is the same fallback the update-progress helper already uses.
export function buildInstallerCard(env = process.env) {
  if (process.platform !== 'win32') throw new Error('Build the installer card on Windows.')

  const zig = findZig(env)
  if (!zig) {
    throw new Error(
      'The Soma installer card could not be built. Install Zig or set ZIG to a Zig executable.'
    )
  }

  const result = spawnSync(
    zig,
    [
      'c++',
      '-target',
      'x86_64-windows-gnu',
      '-O2',
      '-std=c++20',
      '-DNOMINMAX',
      '-Wl,--subsystem,windows',
      join(root, 'card.cpp'),
      '-lgdiplus',
      '-lgdi32',
      '-ldwmapi',
      '-lshell32',
      '-lole32',
      '-o',
      output
    ],
    { cwd: repository, stdio: 'inherit' }
  )
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error('The Soma installer card build failed.')
  stampWindowsHelper(output, 'Soma installer card')
  console.log('[installer-card] built with Zig')
  return 'zig'
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildInstallerCard()
}
