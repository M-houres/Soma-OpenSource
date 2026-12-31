import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const repository = resolve(root, '../..')
const output = join(root, 'build/Release/open-science-update-progress.exe')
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

export function buildWindowsUpdateProgress(env = process.env) {
  if (process.platform !== 'win32') throw new Error('Build the Windows update helper on Windows.')

  const nodeGyp = require.resolve('node-gyp/bin/node-gyp.js')
  const native = spawnSync(process.execPath, [nodeGyp, 'rebuild', '--directory', root], {
    cwd: repository,
    stdio: 'inherit'
  })
  if (!native.error && native.status === 0) {
    stampWindowsHelper(output, 'Soma updater progress helper')
    console.log('[windows-update-progress] built with node-gyp/MSVC')
    return 'node-gyp'
  }

  const zig = findZig(env)
  if (!zig) {
    if (native.error) throw native.error
    throw new Error(
      'The Windows update progress helper could not be built. Install Visual Studio C++ Build Tools, ' +
        'or set ZIG to a Zig executable for the portable fallback.'
    )
  }

  mkdirSync(dirname(output), { recursive: true })
  const fallback = spawnSync(
    zig,
    [
      'c++',
      '-target',
      'x86_64-windows-gnu',
      '-O2',
      '-std=c++20',
      '-municode',
      '-DUNICODE',
      '-D_UNICODE',
      '-DNOMINMAX',
      '-Wl,--subsystem,windows',
      join(root, 'progress.cc'),
      '-luser32',
      '-lgdi32',
      '-lcomctl32',
      '-lshell32',
      '-ldwmapi',
      '-o',
      output
    ],
    { cwd: repository, stdio: 'inherit' }
  )
  if (fallback.error) throw fallback.error
  if (fallback.status !== 0) throw new Error('The Zig Windows helper build failed.')
  stampWindowsHelper(output, 'Soma updater progress helper')
  console.log('[windows-update-progress] built with Zig fallback')
  return 'zig'
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildWindowsUpdateProgress()
}
