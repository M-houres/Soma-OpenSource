import { spawnSync, type SpawnSyncReturns } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { finished } from 'node:stream/promises'
import { runInNewContext } from 'node:vm'

import { describe, expect, it } from 'vitest'
import { load } from 'js-yaml'

import { APP } from '../src/shared/app-config'

const repoRoot = join(__dirname, '..')
const readRepoText = (relativePath: string): string =>
  readFileSync(join(repoRoot, relativePath), 'utf8').replace(/\r\n?/g, '\n')
// Exercise the same packaging dependencies as the installed electron-builder.
const require = createRequire(import.meta.url)

describe('desktop packaging preparation', () => {
  function preparation(
    platform: string,
    compilerStatus = 0,
    cardStatus = 0
  ): {
    run: (context: unknown) => Promise<void>
    calls: string[]
  } {
    const config = load(readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
      beforePack: string
    }
    expect(config.beforePack).toBe('build/prepare-desktop.cjs')
    const calls: string[] = []
    const module = { exports: undefined as unknown as (context: unknown) => Promise<void> }
    const dependencies = Object.assign(
      (name: string): unknown => {
        if (name === './stage-desktop-runtime.cjs')
          return async () => {
            calls.push('stage')
          }
        if (name === 'node:child_process')
          return {
            spawnSync: (_executable: string, args: string[]) => {
              if (
                args.length === 1 &&
                args[0] === join(repoRoot, 'scripts/build-soma-skill-packages.mjs')
              ) {
                calls.push('skill-packages')
                return { status: 0 }
              }
              if (args.length === 1 && args[0] === join(repoRoot, 'build/installer-ui/build.mjs')) {
                calls.push('compile-card')
                return { status: cardStatus }
              }
              expect(args).toEqual([join(repoRoot, 'build/windows-update-progress/build.mjs')])
              calls.push('compile-progress')
              return { status: compilerStatus }
            }
          }
        return require(name)
      },
      { resolve: require.resolve }
    )
    runInNewContext(readFileSync(join(repoRoot, config.beforePack), 'utf8'), {
      module,
      require: dependencies,
      process: { platform, arch: 'x64', execPath: process.execPath }
    })
    return { run: module.exports, calls }
  }

  it.each(['win32', 'darwin', 'linux'])(
    'prepares application resources before staging on %s',
    async (platform) => {
      const { run, calls } = preparation(platform)
      await run({
        electronPlatformName: platform,
        arch: require('builder-util').Arch.x64,
        packager: { projectDir: repoRoot }
      })
      expect(calls).toEqual(
        platform === 'win32'
          ? ['skill-packages', 'compile-progress', 'compile-card', 'stage']
          : ['skill-packages', 'stage']
      )
    }
  )

  it('does not stage a Windows application after progress compilation fails', async () => {
    const { run, calls } = preparation('win32', 1)
    await expect(
      run({
        electronPlatformName: 'win32',
        arch: require('builder-util').Arch.x64,
        packager: { projectDir: repoRoot }
      })
    ).rejects.toThrow('Windows update progress build failed')
    expect(calls).toEqual(['skill-packages', 'compile-progress'])
  })

  it('does not stage a Windows application after the installer card build fails', async () => {
    const { run, calls } = preparation('win32', 0, 1)
    await expect(
      run({
        electronPlatformName: 'win32',
        arch: require('builder-util').Arch.x64,
        packager: { projectDir: repoRoot }
      })
    ).rejects.toThrow('Soma installer card build failed')
    expect(calls).toEqual(['skill-packages', 'compile-progress', 'compile-card'])
  })

  it('rejects cross packaging before starting a compiler or staging', async () => {
    const { run, calls } = preparation('win32')
    await expect(
      run({
        electronPlatformName: 'win32',
        arch: require('builder-util').Arch.arm64,
        packager: { projectDir: repoRoot }
      })
    ).rejects.toThrow('target platform/architecture')
    expect(calls).toEqual([])
  })
})
const builderRequire = createRequire(require.resolve('electron-builder/package.json'))
const appBuilderLibPath = builderRequire.resolve('app-builder-lib/package.json')
const appBuilderLibRoot = dirname(appBuilderLibPath)
const appBuilderRequire = createRequire(appBuilderLibPath)
const { createPackageWithOptions, listPackage } = appBuilderRequire('@electron/asar')

// Use an existing electron-builder NSIS cache; tests must not download a compiler.
function findNsisCompiler(): string | undefined {
  if (process.platform !== 'win32') return undefined
  if (process.env.NSIS_TEST_COMPILER) return process.env.NSIS_TEST_COMPILER
  const cache =
    process.env.ELECTRON_BUILDER_CACHE ??
    join(process.env.LOCALAPPDATA ?? '', 'electron-builder', 'Cache')
  if (!existsSync(cache)) return undefined
  for (const entry of readdirSync(cache, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('nsis')) continue
    const directory = join(cache, entry.name)
    const direct = join(directory, 'makensis.exe')
    if (existsSync(direct)) return direct
    for (const child of readdirSync(directory, { withFileTypes: true })) {
      const compiler = join(directory, child.name, 'makensis.exe')
      if (child.isDirectory() && existsSync(compiler)) return compiler
    }
  }
  return undefined
}

const nsisCompiler = findNsisCompiler()

describe.skipIf(!nsisCompiler).each(['OpenScience', 'Open-Science', 'Soma'])(
  'NSIS data preservation native behavior (%s)',
  (folder) => {
    it.each([
      'missing-parent',
      'missing-install',
      'existing-data',
      'interrupted-backup',
      'backup-conflict',
      'backup-file',
      'invalid-parent'
    ])('protects data during reinstall with %s', (scenario) => {
      const root = mkdtempSync(join(tmpdir(), 'nsis-preservation-'))
      const parent = join(
        root,
        scenario === 'invalid-parent' ? 'invalid?parent' : 'Open Science 科学'
      )
      try {
        const install = join(parent, 'open-science')
        const data = join(install, folder)
        const slot =
          folder === 'OpenScience'
            ? 'per-user'
            : folder === 'Open-Science'
              ? 'per-user-branded'
              : 'per-user-soma'
        const backup = join(parent, `.open-science-update-data-${slot}`)
        const conflict = scenario === 'backup-conflict' || scenario === 'backup-file'
        if (scenario !== 'missing-parent' && scenario !== 'invalid-parent') mkdirSync(parent)
        if (scenario === 'existing-data' || conflict) {
          mkdirSync(data, { recursive: true })
          writeFileSync(join(data, 'sentinel.txt'), 'existing user data')
        }
        if (scenario === 'interrupted-backup' || scenario === 'backup-conflict') {
          mkdirSync(backup)
          writeFileSync(join(backup, 'sentinel.txt'), 'preserved user data')
        }
        if (scenario === 'backup-file') writeFileSync(backup, 'unrelated file')
        const include = readRepoText('build/installer.nsh')
        const macro = include.match(
          /!macro preserveNamedDataRoot DIR BACKUP SLOT FOLDER[\s\S]*?!macroend/
        )?.[0]
        expect(macro).toBeDefined()
        const restore = include.match(
          /!macro restoreNamedDataRoot DIR BACKUP FOLDER[\s\S]*?!macroend/
        )?.[0]
        expect(restore).toBeDefined()
        // Execute the production macro with real NSIS filesystem operations. Redirect only
        // UI output to a file so an error dialog cannot block unattended regression runs.
        const observed = `${macro}\n${restore}`
          .replace(/^\s*DetailPrint (.+)$/gm, 'FileWriteUTF16LE $9 $1')
          .replace(
            /^\s*MessageBox MB_OK\|MB_ICONSTOP (.+?)(?:\s+\/SD\s+IDOK)?$/gm,
            'FileWriteUTF16LE $9 $1'
          )
        const output = join(root, 'result.txt')
        const executable = join(root, 'probe.exe')
        const source = join(root, 'probe.nsi')
        writeFileSync(
          source,
          `\uFEFFUnicode true
!include "LogicLib.nsh"
Name "Isolated data preservation regression"
OutFile "${executable}"
RequestExecutionLevel user
SilentInstall silent
Var backup
Var dataProtectionFailed
Var dataRestoreFailed
${observed}
Section
FileOpen $9 "${output}" w
StrCpy $dataProtectionFailed "0"
StrCpy $dataRestoreFailed "0"
!insertmacro preserveNamedDataRoot "${install}" $backup ${slot} ${folder}
FileWriteUTF16LE $9 "|failed=$dataProtectionFailed|backup=$backup"
!insertmacro restoreNamedDataRoot "${install}" $backup ${folder}
FileWriteUTF16LE $9 "|restoreFailed=$dataRestoreFailed"
FileClose $9
SetErrorLevel 0
SectionEnd
`
        )
        const compile = spawnSync(nsisCompiler!, ['/V2', source], {
          encoding: 'utf8',
          timeout: 15_000
        })
        expect(compile.error).toBeUndefined()
        expect(compile.status, compile.stderr || compile.stdout).toBe(0)
        const run = spawnSync(executable, [], { encoding: 'utf8', timeout: 15_000 })
        expect(run.error).toBeUndefined()
        expect(run.status, run.stderr).toBe(0)
        const result = readFileSync(output, 'utf16le')
        expect(result, result).toContain(
          `|failed=${conflict || scenario === 'invalid-parent' ? '1' : '0'}`
        )
        expect(result, result).toContain('|restoreFailed=0')
        if (scenario === 'existing-data' || scenario === 'interrupted-backup') {
          expect(result).toContain(`|backup=${backup}`)
          expect(readFileSync(join(data, 'sentinel.txt'), 'utf8')).toBe(
            scenario === 'existing-data' ? 'existing user data' : 'preserved user data'
          )
          expect(existsSync(backup)).toBe(false)
        } else if (scenario === 'invalid-parent') {
          expect(result).toContain('code=parent-path-unresolved')
        } else if (conflict) {
          expect(readFileSync(join(data, 'sentinel.txt'), 'utf8')).toBe('existing user data')
          expect(
            readFileSync(scenario === 'backup-file' ? backup : join(backup, 'sentinel.txt'), 'utf8')
          ).toBe(scenario === 'backup-file' ? 'unrelated file' : 'preserved user data')
        } else {
          expect(existsSync(parent)).toBe(scenario !== 'missing-parent')
          expect(existsSync(data)).toBe(false)
        }
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    })
  }
)

describe.skipIf(!nsisCompiler || process.platform !== 'win32')(
  'NSIS native uninstall helper embedding',
  () => {
    it('compiles the helper and embeds it in an executable NSIS probe', () => {
      const root = mkdtempSync(join(tmpdir(), 'nsis-uninstall-helper-'))
      try {
        const projectDir = join(root, 'project')
        const helper = join(
          projectDir,
          'out',
          'windows-installer',
          'x64',
          'windows-uninstall-helper.exe'
        )
        require('./compile-windows-uninstall-helper.cjs')(helper)
        expect(existsSync(helper)).toBe(true)
        const observed = join(root, 'observed.txt')
        const executable = join(root, 'probe.exe')
        const source = join(root, 'probe.nsi')
        writeFileSync(
          source,
          `\uFEFFUnicode true
Name "Uninstall helper embedding probe"
OutFile "${executable}"
RequestExecutionLevel user
SilentInstall silent
!define APP_64
!define PROJECT_DIR "${projectDir}"
!include "${join(repoRoot, 'build/windows-uninstall-helper.nsh')}"
Section
InitPluginsDir
SetOutPath $PLUGINSDIR
!insertmacro extractWindowsUninstallHelper
StrCpy $0 "missing"
IfFileExists "$PLUGINSDIR\\windows-uninstall-helper.exe" 0 +2
StrCpy $0 "present"
FileOpen $9 "${observed}" w
FileWrite $9 "$0"
FileClose $9
SectionEnd
`
        )
        const compile = spawnSync(nsisCompiler!, ['/V2', '/WX', source], {
          encoding: 'utf8',
          timeout: 30_000,
          windowsHide: true
        })
        expect(compile.status, compile.stdout + compile.stderr).toBe(0)
        const run = spawnSync(executable, [], {
          encoding: 'utf8',
          timeout: 30_000,
          windowsHide: true
        })
        expect(run.status, run.stderr || run.stdout).toBe(0)
        expect(readFileSync(observed, 'utf8')).toBe('present')
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    })
  }
)

describe.skipIf(process.platform !== 'win32')(
  'Windows uninstall helper configured data-location guard',
  () => {
    it('flags existing configured data roots inside the installation and accepts moved or external roots', () => {
      const root = mkdtempSync(join(tmpdir(), 'win-helper-data-paths-'))
      try {
        const helper = join(
          root,
          'project',
          'out',
          'windows-installer',
          'x64',
          'windows-uninstall-helper.exe'
        )
        require('./compile-windows-uninstall-helper.cjs')(helper)
        const installation = join(root, 'install')
        const config = join(root, 'config')
        const inside = join(installation, 'CustomResearch')
        const moved = join(installation, 'Soma')
        const external = join(root, 'user-data')
        for (const directory of [installation, config, inside, external]) {
          mkdirSync(directory, { recursive: true })
        }
        const output = join(root, 'paths.txt')
        const run = (dataRoot: string): SpawnSyncReturns<string> => {
          writeFileSync(join(config, 'settings.json'), JSON.stringify({ dataRoot }))
          const env = { ...process.env, OPEN_SCIENCE_CONFIG_ROOT: config }
          delete env.OPEN_SCIENCE_E2E_STORAGE_ROOT
          return spawnSync(
            helper,
            [
              'program-data-paths',
              '--install-path',
              installation,
              '--output',
              output,
              '--max-line-length',
              '1024',
              '--reject-inside'
            ],
            { encoding: 'utf8', timeout: 15_000, windowsHide: true, env }
          )
        }

        const nested = run(inside)
        expect(nested.status, nested.stderr || nested.stdout).toBe(3)
        expect(readFileSync(output, 'utf16le')).toContain('CustomResearch')
        // A preserved root no longer exists at its original path, so an upgrade may continue.
        expect(run(moved).status).toBe(0)
        const ordinary = run(external)
        expect(ordinary.status, ordinary.stderr || ordinary.stdout).toBe(0)
        expect(readFileSync(output, 'utf16le').replaceAll('\r\n', '')).toBe('')
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    })

    it('reads a configured data root from the legacy .soma profile when no override is set', () => {
      const root = mkdtempSync(join(tmpdir(), 'win-helper-legacy-data-'))
      try {
        const helper = join(
          root,
          'project',
          'out',
          'windows-installer',
          'x64',
          'windows-uninstall-helper.exe'
        )
        require('./compile-windows-uninstall-helper.cjs')(helper)
        const installation = join(root, 'install')
        const home = join(root, 'home')
        const legacySettings = join(home, '.soma', 'settings.json')
        const inside = join(installation, 'CustomLegacyResearch')
        mkdirSync(inside, { recursive: true })
        mkdirSync(join(home, '.soma'), { recursive: true })
        writeFileSync(legacySettings, JSON.stringify({ dataRoot: inside }))
        const env = { ...process.env, USERPROFILE: home }
        delete env.OPEN_SCIENCE_CONFIG_ROOT
        delete env.OPEN_SCIENCE_E2E_STORAGE_ROOT
        const output = join(root, 'paths.txt')

        const result = spawnSync(
          helper,
          [
            'program-data-paths',
            '--install-path',
            installation,
            '--output',
            output,
            '--max-line-length',
            '1024',
            '--reject-inside'
          ],
          { encoding: 'utf8', timeout: 15_000, windowsHide: true, env }
        )

        expect(result.status, result.stderr || result.stdout).toBe(3)
        expect(readFileSync(output, 'utf16le')).toContain('CustomLegacyResearch')
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    })
  }
)

describe.skipIf(!nsisCompiler)('NSIS retired backend cleanup', () => {
  it('removes only the retired nested backend trees and keeps current dependencies', () => {
    const root = mkdtempSync(join(tmpdir(), 'nsis-backend-cleanup-'))
    try {
      const install = join(root, 'Soma')
      const backend = join(install, 'resources/backend/out/backend')
      const currentDependencies = join(install, 'resources/backend/node_modules')
      mkdirSync(join(backend, 'node_modules/@prisma/client'), { recursive: true })
      writeFileSync(join(backend, 'node_modules/@prisma/client/stale.txt'), 'stale')
      mkdirSync(join(backend, 'out/backend/node_modules'), { recursive: true })
      writeFileSync(join(backend, 'out/backend/node_modules/stale.txt'), 'stale')
      mkdirSync(join(backend, 'resources/default-envs'), { recursive: true })
      writeFileSync(join(backend, 'resources/default-envs/stale.txt'), 'stale')
      writeFileSync(join(backend, 'index.cjs'), 'current entry')
      mkdirSync(currentDependencies, { recursive: true })
      writeFileSync(join(currentDependencies, 'current.txt'), 'current dependency')

      const include = readRepoText('build/installer.nsh')
      const macro = include.match(/!macro removeRetiredBackendStaging[\s\S]*?!macroend/)?.[0]
      expect(macro).toBeDefined()
      const executable = join(root, 'probe.exe')
      const source = join(root, 'probe.nsi')
      writeFileSync(
        source,
        `\uFEFFUnicode true
!include "LogicLib.nsh"
Name "Isolated retired backend cleanup regression"
OutFile "${executable}"
RequestExecutionLevel user
SilentInstall silent
${macro}
Section
!insertmacro removeRetiredBackendStaging "${backend}"
SectionEnd
`
      )

      const compile = spawnSync(nsisCompiler!, ['/V2', source], {
        encoding: 'utf8',
        timeout: 15_000
      })
      expect(compile.error).toBeUndefined()
      expect(compile.status, compile.stderr || compile.stdout).toBe(0)
      const run = spawnSync(executable, [], { encoding: 'utf8', timeout: 15_000 })
      expect(run.error).toBeUndefined()
      expect(run.status, run.stderr).toBe(0)

      expect(existsSync(join(backend, 'node_modules'))).toBe(false)
      expect(existsSync(join(backend, 'out'))).toBe(false)
      expect(existsSync(join(backend, 'resources'))).toBe(false)
      expect(readFileSync(join(backend, 'index.cjs'), 'utf8')).toBe('current entry')
      expect(readFileSync(join(currentDependencies, 'current.txt'), 'utf8')).toBe(
        'current dependency'
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe.skipIf(!nsisCompiler)('NSIS Windows compatibility preflight', () => {
  it('detects the native architecture on a supported 64-bit Windows host', () => {
    const root = mkdtempSync(join(tmpdir(), 'nsis-windows-compatibility-'))
    try {
      const include = readRepoText('build/installer.nsh')
      const compatibility = include.match(
        /!macro somaRequireSupportedWindows[\s\S]*?!macroend/
      )?.[0]
      expect(compatibility).toBeDefined()
      const output = join(root, 'result.txt')
      const executable = join(root, 'probe.exe')
      const source = join(root, 'probe.nsi')
      writeFileSync(
        source,
        `\uFEFFUnicode true
!include "LogicLib.nsh"
!include "WinVer.nsh"
Name "Isolated Windows compatibility regression"
OutFile "${executable}"
RequestExecutionLevel user
SilentInstall silent
${compatibility}
Section
!insertmacro somaRequireSupportedWindows
FileOpen $9 "${output}" w
FileWriteUTF16LE $9 "passed|architecture=$R1"
FileClose $9
SectionEnd
`
      )

      const compile = spawnSync(nsisCompiler!, ['/V2', source], {
        encoding: 'utf8',
        timeout: 30_000
      })
      expect(compile.error).toBeUndefined()
      expect(compile.status, compile.stderr || compile.stdout).toBe(0)
      const run = spawnSync(executable, [], { encoding: 'utf8', timeout: 15_000 })
      expect(run.error).toBeUndefined()
      expect(run.status, run.stderr).toBe(0)
      expect(readFileSync(output, 'utf16le')).toBe('passed|architecture=x64')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('packaging config', () => {
  it('loads both tiktoken WASM encodings from a packed ASAR in Electron', async () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'tiktoken-asar-')))
    try {
      const source = join(root, 'source')
      const archive = join(root, 'app.asar')
      mkdirSync(source)
      cpSync(dirname(require.resolve('tiktoken')), join(source, 'node_modules', 'tiktoken'), {
        recursive: true
      })
      writeFileSync(
        join(source, 'probe.cjs'),
        `const { get_encoding } = require('tiktoken')
const counts = {}
for (const profile of ['cl100k_base', 'o200k_base']) {
  const encoding = get_encoding(profile)
  try {
    counts[profile] = encoding.encode('x'.repeat(1024)).length
  } finally {
    encoding.free()
  }
}
process.stdout.write(JSON.stringify({ counts, modulePath: require.resolve('tiktoken') }))
`
      )
      // ASAR resolves with a writable stream before its queued writes finish.
      const archiveStream = await createPackageWithOptions(source, archive, {})
      await finished(archiveStream)
      expect(listPackage(archive).map((entry: string) => entry.replaceAll('\\', '/'))).toContain(
        '/node_modules/tiktoken/tiktoken_bg.wasm'
      )
      // Remove the source tree so the child can only load the archived JavaScript and WASM.
      rmSync(source, { recursive: true, force: true })
      const result = spawnSync(require('electron') as string, [join(archive, 'probe.cjs')], {
        cwd: root,
        encoding: 'utf8',
        timeout: 10_000,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_PATH: '' }
      })
      expect(result.error).toBeUndefined()
      expect(result.status, result.stderr).toBe(0)
      expect(JSON.parse(result.stdout)).toEqual({
        // A byte-length fallback would return 256; both real encodings return 128.
        counts: { cl100k_base: 128, o200k_base: 128 },
        modulePath: join(archive, 'node_modules', 'tiktoken', 'tiktoken.cjs')
      })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it.each(['module', 'commonjs', undefined])(
    'runs unpacked notebook scripts beneath an ancestor package with type %s',
    async (type) => {
      const root = mkdtempSync(join(tmpdir(), 'notebook-package-scope-'))
      try {
        writeFileSync(join(root, 'package.json'), JSON.stringify({ type }))
        const source = join(root, 'source')
        const resources = join(root, 'installed', 'resources')
        mkdirSync(source)
        mkdirSync(resources, { recursive: true })
        // The app manifest stays inside app.asar, outside the unpacked scripts' ancestor chain.
        writeFileSync(join(source, 'package.json'), '{"type":"commonjs"}')
        cpSync(join(repoRoot, 'resources/notebook'), join(source, 'resources/notebook'), {
          recursive: true
        })
        await createPackageWithOptions(source, join(resources, 'app.asar'), {
          unpackDir: 'resources'
        })
        const notebook = join(resources, 'app.asar.unpacked', 'resources', 'notebook')
        const run = (script: string, args: string[] = [], input = ''): SpawnSyncReturns<string> =>
          spawnSync(process.execPath, [join(notebook, script), ...args], {
            cwd: root,
            input,
            encoding: 'utf8',
            timeout: 10_000,
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
          })

        const repl = run('repl_loop.js', [], '{"req_id":"scope","code":"return 6 * 7"}\n')
        expect(repl.stderr).toBe('')
        expect(repl.status).toBe(0)
        expect(JSON.parse(repl.stdout)).toMatchObject({
          req_id: 'scope',
          error: null,
          result: '42'
        })

        const receiptId = 'scope-test'
        const pending = join(root, `kernel.pending.${receiptId}.json`)
        writeFileSync(pending, JSON.stringify({ receiptId }))
        const host = run('kernel_process_host.js', [
          pending,
          receiptId,
          process.execPath,
          '-e',
          'process.stdout.write("started")'
        ])
        expect(host.stderr).toBe('')
        expect(host.status).toBe(0)
        expect(host.stdout).toBe('started')

        // Reach the real worker's protocol validation without creating evidence or requiring Git.
        const worker = run('file_evidence_worker.js', [], '{"operation":"invalid"}')
        expect(worker.stderr).toBe('')
        expect(worker.status).toBe(1)
        expect(JSON.parse(worker.stdout)).toEqual({
          ok: false,
          error: 'Unsupported file-evidence worker operation.'
        })
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
  )

  it('keeps the macOS internal bundle name aligned with generated Helper names', () => {
    const yml = readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')
    const productName = yml.match(/^productName: (.+)$/m)?.[1]
    const bundleName = yml.match(/^ {4}CFBundleName: (.+)$/m)?.[1]
    // Electron resolves its Helper using CFBundleName; electron-builder names it from productName.
    // Finder branding belongs in CFBundleDisplayName and dmg.contents.name instead.
    expect(productName).toBeTruthy()
    expect(bundleName).toBe(productName)
  })

  it('locks the public Soma product identity across package and installer metadata', () => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')) as {
      name: string
      productName: string
      desktopName: string
      description: string
      author: string
      homepage: string
      bin: Record<string, string>
    }
    const builder = load(readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
      appId: string
      productName: string
      copyright: string
      win: {
        executableName: string
        artifactName: string
        fileAssociations: Array<{ name: string; description: string }>
      }
      nsis: { artifactName: string; guid: string }
      publish: { url: string }
    }
    const updater = readFileSync(join(repoRoot, 'dev-app-update.yml'), 'utf8')

    expect(pkg).toMatchObject({
      name: 'soma',
      productName: 'Soma',
      desktopName: 'soma.desktop',
      author: 'Soma',
      homepage: 'https://soma.restin.top'
    })
    expect(pkg.description).toContain('Soma')
    expect(pkg.description).not.toContain('Open-Science')
    expect(pkg.bin.soma).toBe('cli/index.mjs')
    expect(builder).toMatchObject({
      appId: 'top.restin.soma',
      productName: 'Soma',
      copyright: 'Copyright © 2026 Soma'
    })
    expect(builder.win.executableName).toBe('soma')
    expect(builder.win.artifactName).toBe('${productName}-${version}-win-${arch}.${ext}')
    expect(builder.nsis.artifactName).toBe('${productName}-${version}-win-${arch}-setup.${ext}')
    expect(builder.nsis.guid).toBe('687a68f8-8cd6-554d-985c-409a375369d8')
    expect(builder.win.fileAssociations[0]).toMatchObject({
      name: 'Soma Research Session',
      description: 'Soma Research Session package'
    })
    const updateFeedUrl = new URL('.', APP.update.manifestUrl).href.replace(/\/$/u, '')
    expect(builder.publish.url).toBe(updateFeedUrl)
    expect(updater).toContain(`url: ${updateFeedUrl}`)
    expect(updater).toContain('updaterCacheDirName: soma-updater')
    expect(`${pkg.name}\n${pkg.description}\n${JSON.stringify(builder)}\n${updater}`).not.toContain(
      'aipoch-${name}'
    )
  })

  it('ships the exec-loop scripts unpacked from the asar', () => {
    // The notebook driver resolves <process.resourcesPath>/notebook/python_loop.py and
    // .../r_loop.R in the packaged app, so both must exist in the repo AND asarUnpack must cover
    // them (electron-builder only unpacks matched globs).
    expect(existsSync(join(repoRoot, 'resources/notebook/python_loop.py'))).toBe(true)
    expect(existsSync(join(repoRoot, 'resources/notebook/r_loop.R'))).toBe(true)
    expect(existsSync(join(repoRoot, 'resources/notebook/kernel_process_host.js'))).toBe(true)
    expect(existsSync(join(repoRoot, 'resources/notebook/file_evidence_worker.js'))).toBe(true)
    const yml = readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')
    const { asarUnpack } = load(yml) as { asarUnpack: string[] }
    expect(
      asarUnpack.some((pattern) => ['resources/**', 'resources/notebook/**'].includes(pattern))
    ).toBe(true)
  })

  it('ships only the core Skill tree and installs every other Skill from packages', () => {
    const builder = load(readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
      files: string[]
    }
    expect(builder.files).toContain('!resources/skills/*')
    expect(builder.files).toContain('!resources/skill-packages{,/**/*}')
    expect(builder.files).toContain('resources/skills/manifest.json')
    expect(builder.files).toContain('resources/skills/metadata-index.json')

    const coreIds = JSON.parse(
      readFileSync(join(repoRoot, 'src/shared/soma-skill-core-ids.json'), 'utf8')
    ) as string[]
    const packagedSkillIds = builder.files
      .filter((entry) => entry.startsWith('resources/skills/') && entry.endsWith('{,/**/*}'))
      .map((entry) => entry.slice('resources/skills/'.length, -'{,/**/*}'.length))
      .sort()
    expect(packagedSkillIds).toEqual([...coreIds].sort())
    expect(existsSync(join(repoRoot, 'resources/skill-packages/manifest.json'))).toBe(true)
  })

  it('excludes non-runtime trees and every source case from packaged files', () => {
    const builder = load(readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
      files: string[]
    }
    expect(builder.files).toContain('!{artifacts,release,services,website}{,/**/*}')

    expect(builder.files).toContain('!resources/cases{,/**/*}')
    expect(builder.files).toContain('!resources/default-envs{,/**/*}')
    expect(builder.files).toContain('!resources/default-envs-bundled{,/**/*}')
  })

  it('delivers the default Python runtime from the CDN instead of the installer', () => {
    const builder = load(readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
      win: { extraResources: Array<{ from: string; to: string }> }
      files: string[]
    }
    // 137 MiB of Python used to ship in every installer. It is fetched on first Notebook use with
    // progress, resume and retry, so no extraResources entry may reintroduce it.
    expect(builder.win.extraResources.some((entry) => entry.from.includes('default-envs'))).toBe(
      false
    )
    expect(builder.files).toContain('!resources/default-envs-bundled{,/**/*}')
    const appConfig = readFileSync(join(repoRoot, 'src/shared/app-config.ts'), 'utf8')
    expect(appConfig).toContain('https://soma.restin.top/open-science')
  })

  it('ships only the supported Electron locales and compresses the installer', () => {
    const builder = load(readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')) as {
      electronLanguages: string[]
      compression: string
    }

    expect(builder.electronLanguages).toEqual(['zh-CN', 'en-US'])
    expect(builder.compression).toBe('maximum')
  })

  it('ships the versioned Specialist contribution template guidance unpacked from the asar', () => {
    expect(existsSync(join(repoRoot, 'resources/specialists/template/v1/README.txt'))).toBe(true)
    const yml = readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')
    expect((load(yml) as { asarUnpack: string[] }).asarUnpack).toContain('resources/**')
  })

  it('ships the case package trust store inside unpacked application resources', () => {
    const trustPath = join(repoRoot, 'resources/case-package-trust.json')
    expect(existsSync(trustPath)).toBe(true)
    const trust = JSON.parse(readFileSync(trustPath, 'utf8')) as {
      schemaVersion: number
      keys: Array<{ keyId: string; publicKey: string; status: string }>
    }
    expect(trust.schemaVersion).toBe(1)
    expect(trust.keys.some((key) => key.status === 'active' && key.publicKey.length > 0)).toBe(true)
    expect(
      trust.keys.some(
        (key) => key.status === 'active' && key.keyId === 'soma-cases-production-2026-10'
      )
    ).toBe(true)
    expect(trust.keys.some((key) => key.keyId === 'soma-cases-staging-2026-10')).toBe(false)
    const yml = readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')
    expect((load(yml) as { asarUnpack: string[] }).asarUnpack).toContain('resources/**')
  })

  it('ships micromamba as a per-platform extraResource to Contents/Resources', () => {
    const yml = readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')
    // Staged per-platform binaries copied to the resources root under the name micromamba(.exe).
    expect(yml).toContain('resources/bin/mac/${arch}/micromamba')
    expect(yml).toContain('resources/bin/win/${arch}/micromamba.exe')
    expect(yml).toContain('resources/bin/linux/${arch}/micromamba')
    expect(yml).toContain('to: micromamba')
  })

  it('ships the independently pinned compatibility runner only on Windows', () => {
    const yml = readFileSync(join(repoRoot, 'electron-builder.yml'), 'utf8')
    expect(yml).toContain('resources/bin/win/${arch}/micromamba-compat.exe')
    expect(yml).toContain('to: micromamba-compat.exe')
    expect(yml).not.toContain('resources/bin/mac/${arch}/micromamba-compat')
    expect(yml).not.toContain('resources/bin/linux/${arch}/micromamba-compat')
  })

  it('macOS entitlements disable library validation for conda dylibs', () => {
    const plist = readFileSync(join(repoRoot, 'build/entitlements.mac.plist'), 'utf8')
    expect(plist).toContain('com.apple.security.cs.disable-library-validation')
    expect(plist).toContain('com.apple.security.cs.allow-dyld-environment-variables')
    expect(plist).toContain('com.apple.security.cs.allow-jit')
    expect(plist).toContain('com.apple.security.cs.allow-unsigned-executable-memory')
  })

  it('the ad-hoc signer signs the bundled micromamba binary', () => {
    const hook = readFileSync(join(repoRoot, 'build/adhoc-sign.cjs'), 'utf8')
    expect(hook).toContain('micromamba')
  })
})

describe('NSIS installer include (build/installer.nsh)', () => {
  const include = readRepoText('build/installer.nsh')

  it('rejects unsupported Windows versions and processor architectures before extraction', () => {
    expect(include).toContain('!include "WinVer.nsh"')
    const compatibility =
      include.match(/!macro somaRequireSupportedWindows([\s\S]*?)!macroend/)?.[1] ?? ''
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(include).toContain('!define SOMA_MIN_WINDOWS_BUILD 19041')
    expect(include).toContain('${IfNot} ${AtLeastWin10}')
    expect(compatibility).toContain('${IfNot} ${AtLeastBuild} ${SOMA_MIN_WINDOWS_BUILD}')
    expect(compatibility).toContain('kernel32::IsWow64Process2(p R3, *i .R4, *i .R5)i.R6')
    expect(compatibility).toContain('${ElseIf} $R5 == 0x8664')
    expect(compatibility).toContain('${ElseIf} $R5 == 0xaa64')
    expect(compatibility).toContain('${If} $R1 == "x86"')
    expect(compatibility).toContain('${If} $R1 == "arm64"')
    expect(compatibility).toContain('${IfNot} ${AtLeastBuild} 22000')
    expect(compatibility).toContain(
      'Windows 11 ARM64 detected; continuing through Windows x64 emulation.'
    )
    expect(compatibility).toContain('SetErrorLevel 50')
    expect(compatibility).toContain('${IfNot} ${Silent}')
    expect(compatibility).toContain('Windows 7、8 和 8.1')
    expect(compatibility).toContain('32 位 Windows')
    expect(compatibility).toContain('Windows 11 ARM64 detected')
    expect(compatibility).toContain('Windows 10 ARM')
    expect(init.trimStart()).toMatch(/^!insertmacro somaRequireSupportedWindows/)
  })

  it('removes the retired nested backend before the new app can launch', () => {
    const cleanup =
      include.match(/!macro removeRetiredBackendStaging([\s\S]*?)!macroend/)?.[0] ?? ''
    expect(cleanup).toContain('"${BACKEND}\\node_modules"')
    expect(cleanup).toContain('"${BACKEND}\\out"')
    expect(cleanup).toContain('"${BACKEND}\\resources"')
    expect(include).toContain(
      '!insertmacro removeRetiredBackendStaging "$INSTDIR\\resources\\backend\\out\\backend"'
    )
  })

  it('overrides the failed-uninstall handling for both registry passes', () => {
    // electron-builder's handleUninstallResult turns ANY non-zero old-uninstaller exit code into
    // a fatal "Failed to uninstall old application files" dialog. Older assisted installers did
    // not normalize that code (quitSuccess is ONE_CLICK-only), so the include must keep the
    // resilient handler for both the SHELL_CONTEXT and the HKEY_CURRENT_USER passes.
    expect(include).toMatch(/!macro customUnInstallCheck\b/)
    expect(include).toMatch(/!macro customUnInstallCheckCurrentUser\b/)
  })

  it('hands the first failed old-uninstaller attempt to project recovery without a misleading close-app dialog', () => {
    // installUtil runs before customUnInstallCheck. If it loops internally, users see
    // appCannotBeClosed after five non-zero exits even though that same exit may mean a stale or
    // partially removed first-install registration. Return the first failure to the path-scoped
    // recovery in this include instead of blaming a process that may not exist.
    const installUtil = readFileSync(
      join(appBuilderLibRoot, 'templates/nsis/include/installUtil.nsh'),
      'utf8'
    )
    const uninstallOldVersion =
      installUtil.match(/Function uninstallOldVersion([\s\S]*?)FunctionEnd/)?.[1] ?? ''
    const checkResult = uninstallOldVersion.slice(uninstallOldVersion.indexOf('CheckResult:'))

    expect(uninstallOldVersion).not.toContain('$(appCannotBeClosed)')
    expect(checkResult).toMatch(/CheckResult:[\s\S]*?Return\s+DoesNotExist:/)
    expect(checkResult).not.toContain('Goto UninstallLoop')
  })

  it('continues the install when the old version is already gone despite a non-zero exit code', () => {
    // The spurious-exit-2 case: the uninstall completed but a benign trailing error leaked as the
    // process exit code. Detect it by the old executable no longer existing and keep installing.
    // The sentinel is parameterized on the pass's own install dir ($INSTDIR for SHELL_CONTEXT,
    // the registry-read per-user dir for HKEY_CURRENT_USER).
    expect(include).toContain('${FileExists} "${DIR}\\${APP_EXECUTABLE_FILENAME}"')
  })

  it('sweeps install-dir processes by executable path and retries the old uninstaller once', () => {
    // The real-lock case: a background child running from the install dir still holds files.
    // Native Toolhelp inventory queries the full image path, anchors it to this install directory,
    // and terminates only matching processes before retrying the old uninstaller once.
    const processes = readRepoText('build/windows-install-processes.nsh')
    expect(include).toContain('!include "${BUILD_RESOURCES_DIR}\\windows-install-processes.nsh"')
    expect(include).toContain('!insertmacro openScienceInstallProcesses')
    expect(include).not.toContain('Get-CimInstance')
    expect(processes).toContain('CreateToolhelp32Snapshot')
    expect(processes).toContain('QueryFullProcessImageNameW')
    expect(processes).toContain('TerminateProcess')
    expect(processes).toContain('StrCpy $R2 "$R2\\"')
    expect(processes).toContain('&w260 .R0')
    expect(processes).toContain('openScienceInstallProcessFailureIsBlocker')
    expect(processes).toContain('openScienceInstallProcessNameMayBelongToInstall')
    expect(processes).toContain('${ElseIf} ${ERROR} = 5')
    expect(processes).toContain('notebook-appcontainer-host.exe')
    expect(include).toContain('$(uninstallFailed): $R0')
    expect(include).toContain('SetErrorLevel 2')
  })

  it('answers the running-app probe with native Toolhelp inventory', () => {
    const hook = include.match(/!macro customCheckAppRunning([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(hook).toContain('openScienceInstallProcesses "$INSTDIR" find $R0')
    expect(hook).toContain('openScienceInstallProcesses "$INSTDIR" stop $R0')
    expect(hook).toContain('/SD IDCANCEL IDRETRY customCheckAppRunning_inventory')
    expect(hook).toContain('/SD IDCANCEL IDRETRY customCheckAppRunning_close')
    expect(hook).not.toContain('$(appRunning)')
    expect(hook).not.toContain('tasklist')
    expect(hook).not.toContain('powershell.exe')
    expect(hook).not.toContain('Get-CimInstance')
  })

  it('fails silent installs through the update receipt instead of a blocking dialog', () => {
    const failure = include.match(/!macro quitWithInstallFailure([\s\S]*?)!macroend/)?.[1] ?? ''
    const uninstallerCheck =
      include.match(/Function ensureExistingUninstallerIsWritable([\s\S]*?)FunctionEnd/)?.[1] ?? ''
    expect(failure).toContain('Push "failed"')
    expect(failure).toContain('Call writeUpdateReceipt')
    expect(uninstallerCheck).toContain('quitWithInstallFailure')
    expect(uninstallerCheck).not.toContain('${ifNot} ${isForceRun}')
  })

  it('never kills by image name when the path-scoped sweep cannot run', () => {
    // taskkill /IM matches the exe name in ANY directory — a second install or the portable zip
    // copy would be killed too, discarding unsaved work. When native inventory cannot be verified
    // the installer must tell the user to close Soma instead of widening the kill.
    const code = include
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n')
    expect(code).not.toContain('taskkill')
    expect(include).toContain('image-name kills are disabled')
    expect(include).toContain('Close every Soma window, then choose Retry.')
  })

  it('retries the old uninstaller exactly once', () => {
    // A single follow-up attempt after the kill; the original ExecWait lives in
    // electron-builder's uninstallOldVersion, so exactly one may appear here. Assert the
    // invocation's semantic parts rather than the full literal line, so a benign reformat
    // (flag reorder, whitespace) does not break the test without a behavior change.
    const attempts = include.match(/ExecWait '"\$PLUGINSDIR\\old-uninstaller\.exe/g) ?? []
    expect(attempts).toHaveLength(1)
    expect(include).toContain('/S /KEEP_APP_DATA $0')
    expect(include).toContain('_?=${DIR}')
  })

  it('runs the retry with TEMP and TMP on the old installation volume', () => {
    // electron-builder's updated uninstall atomically moves the old installation into the
    // uninstaller's $PLUGINSDIR. A custom D: install with the ordinary C: TEMP turns that into a
    // cross-volume move/copy — including a nested OpenScience data root — and can abort with exit
    // code 2. The recovery attempt must give the child uninstaller a same-volume plugin directory,
    // then restore this installer's environment after ExecWait returns.
    const recovery =
      include.match(/!macro uninstallFailureRecoveryAt DIR([\s\S]*?)!macroend/)?.[1] ?? ''
    const retryAt = recovery.indexOf('ExecWait')

    expect(recovery).toContain('GetFullPathName $R2 "${DIR}\\.."')
    expect(recovery).toContain('GetTempFileName $R5 "$R2"')
    expect(recovery).toMatch(/SetEnvironmentVariable\(t, t\)i \("TEMP", "\$R5"\)/)
    expect(recovery).toMatch(/SetEnvironmentVariable\(t, t\)i \("TMP", "\$R5"\)/)
    expect(recovery.indexOf('("TEMP", "$R5")')).toBeLessThan(retryAt)
    expect(recovery.indexOf('("TMP", "$R5")')).toBeLessThan(retryAt)
    expect(recovery.lastIndexOf('("TEMP", "$R3")')).toBeGreaterThan(retryAt)
    expect(recovery.lastIndexOf('("TMP", "$R4")')).toBeGreaterThan(retryAt)
  })

  it('preserves a nested OpenScience data root around the uninstall retry', () => {
    // The reporter's configured data root is <install dir>\OpenScience. An updated NSIS
    // uninstaller moves every child of the install directory into its disposable $PLUGINSDIR, so
    // a successful retry must first move that data root to a separate sibling and restore it
    // before the new installer continues.
    const preserve =
      include.match(/!macro preserveRetryDataRoot DIR BACKUP FOLDER([\s\S]*?)!macroend/)?.[1] ?? ''
    const restore =
      include.match(
        /!macro restoreRetryDataRoot DIR BACKUP REGISTERED_BACKUP FOLDER([\s\S]*?)!macroend/
      )?.[1] ?? ''
    const recovery = (
      include.match(/!macro uninstallFailureRecoveryAt DIR([\s\S]*?)!macroend/)?.[1] ?? ''
    )
      .replace(
        '!insertmacro preserveRetryDataRoot ${DIR} $retryLegacyDataBackup OpenScience',
        preserve.replaceAll('${BACKUP}', '$R7').replaceAll('${FOLDER}', 'OpenScience')
      )
      .replace(
        '!insertmacro restoreRetryDataRoot ${DIR} $retryLegacyDataBackup ${REGISTERED_BACKUP} OpenScience',
        restore.replaceAll('${BACKUP}', '$R7').replaceAll('${FOLDER}', 'OpenScience')
      )
    const preserveAt = recovery.indexOf('Rename "${DIR}\\OpenScience" "$R7"')
    const retryAt = recovery.indexOf('ExecWait')
    const restoreAt = recovery.indexOf('Rename "$R7" "${DIR}\\OpenScience"')
    const preserveErrorAt = recovery.indexOf('Could not safely preserve')
    const preserveQuitAt = recovery.indexOf('quitWithInstallFailure', preserveErrorAt)
    const restoreErrorAt = recovery.indexOf('The preserved data remains at: $R7')
    const restoreQuitAt = recovery.indexOf('quitWithInstallFailure', restoreErrorAt)
    const retryResultAt = recovery.indexOf('${if} $R0 != 0', retryAt)
    const clearPreservedPathAt = recovery.indexOf('StrCpy $R7 ""', restoreAt)

    expect(preserveAt).toBeGreaterThan(-1)
    expect(preserveAt).toBeLessThan(retryAt)
    expect(preserveErrorAt).toBeLessThan(preserveQuitAt)
    expect(preserveQuitAt).toBeLessThan(retryAt)
    expect(restoreAt).toBeGreaterThan(retryAt)
    expect(restoreAt).toBeLessThan(retryResultAt)
    expect(restoreErrorAt).toBeLessThan(restoreQuitAt)
    expect(restoreQuitAt).toBeLessThan(retryResultAt)
    expect(clearPreservedPathAt).toBeGreaterThan(restoreQuitAt)
  })

  it('keeps registered data backups outside the install tree until recovery finishes', () => {
    // A still-running old process can recreate <install>\OpenScience after customInit moved the
    // registered data aside. Run force-kill + retry before restoring the authoritative backup in
    // both uninstall hooks. If recovery also preserves a newly-created directory, retain it at
    // its unique sibling path instead of overwriting either copy or feeding it to the uninstaller.
    const recovery =
      include.match(
        /!macro restoreRetryDataRoot DIR BACKUP REGISTERED_BACKUP FOLDER([\s\S]*?)!macroend/
      )?.[1] ?? ''
    const shellCheck = include.match(/!macro customUnInstallCheck([\s\S]*?)!macroend/)?.[1] ?? ''
    const userCheck =
      include.match(/!macro customUnInstallCheckCurrentUser([\s\S]*?)!macroend/)?.[1] ?? ''
    const conflictBranch =
      recovery
        .replaceAll('${BACKUP}', '$R7')
        .match(/\$\{if\} "\$\{REGISTERED_BACKUP\}" != ""([\s\S]*?)\$\{else\}/)?.[1] ?? ''
    const shellRecoveryAt = shellCheck.indexOf('!insertmacro uninstallFailureRecoveryAt')
    const shellRestoreAt = shellCheck.indexOf('!insertmacro restoreNestedDataRoot')
    const userRecoveryAt = userCheck.indexOf('!insertmacro uninstallFailureRecoveryAt')
    const userRestoreAt = userCheck.indexOf('!insertmacro restoreNestedDataRoot')

    expect(shellRecoveryAt).toBeGreaterThan(-1)
    expect(shellRecoveryAt).toBeLessThan(shellRestoreAt)
    expect(userRecoveryAt).toBeGreaterThan(-1)
    expect(userRecoveryAt).toBeLessThan(userRestoreAt)
    expect(shellCheck).toContain('!insertmacro uninstallFailureRecoveryAt $INSTDIR $R8')
    expect(userCheck).toContain(
      '!insertmacro uninstallFailureRecoveryAt $perUserInstallDirCache $perUserDataBackup'
    )
    expect(conflictBranch).toContain('Additional data created during the update remains at: $R7')
    expect(conflictBranch).not.toContain('Rename "$R7" "${DIR}\\OpenScience"')
  })

  it('protects registered nested data roots before the first old-uninstaller attempt', () => {
    // Recovery-only protection is too late: the first old uninstaller can succeed after moving
    // <install>\OpenScience into its disposable $PLUGINSDIR. customInit runs before the install
    // section, so it must move registered data roots out first; each post-uninstall hook restores
    // its root even when the first attempt returns zero.
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    const machineProtection =
      include.match(/!macro protectMachineDataRootForSelectedMode([\s\S]*?)!macroend/)?.[1] ?? ''
    const shellCheck = include.match(/!macro customUnInstallCheck([\s\S]*?)!macroend/)?.[1] ?? ''
    const userCheck =
      include.match(/!macro customUnInstallCheckCurrentUser([\s\S]*?)!macroend/)?.[1] ?? ''

    expect(init).toContain('ReadRegStr $perMachineInstallDirCache HKEY_LOCAL_MACHINE')
    expect(init).toContain('ReadRegStr $perUserInstallDirCache HKEY_CURRENT_USER')
    expect(init).not.toContain('ReadRegStr $shellInstallDirCache SHELL_CONTEXT')
    expect(init.match(/!insertmacro preserveNestedDataRoot/g) ?? []).toHaveLength(1)
    expect(machineProtection).toContain(
      '!insertmacro preserveNestedDataRoot $perMachineInstallDirCache $perMachineDataBackup machine'
    )
    expect(init).toContain(
      '!insertmacro preserveNestedDataRoot $perUserInstallDirCache $perUserDataBackup per-user'
    )
    expect(shellCheck.indexOf('!insertmacro restoreNestedDataRoot')).toBeGreaterThan(-1)
    expect(shellCheck.indexOf('!insertmacro restoreNestedDataRoot')).toBeGreaterThan(
      shellCheck.indexOf('${if} $R0 != 0')
    )
    expect(userCheck.indexOf('!insertmacro restoreNestedDataRoot')).toBeGreaterThan(-1)
    expect(userCheck.indexOf('!insertmacro restoreNestedDataRoot')).toBeGreaterThan(
      userCheck.indexOf('${if} $R0 != 0')
    )
    expect(include).toContain('!define MUI_CUSTOMFUNCTION_ABORT restorePreservedOnAbort')
    expect(include).toContain('Function restorePreservedOnAbort')
    expect(include).toContain('Function .onInstFailed')
    // Normal GUI shutdown includes the unelevated -> elevated UAC handoff. Restoring there would
    // race the inner installer's later HKCU uninstall pass; interrupted backups are deterministic
    // and are adopted by the next installer instead.
    expect(include).not.toContain('Function .onGUIEnd')
  })

  it('waits for the final all-users mode before touching a distinct machine data root', () => {
    // customInit runs before an elevated assisted user makes the final install-mode choice. A
    // current-user install must not fail because an unrelated HKLM data folder is busy. Keep the
    // silent path protected in customInit, but otherwise chain protection into the instfiles-page
    // preflight, after the mode page has committed the final selection and before the section runs.
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    const machineProtection =
      include.match(/!macro protectMachineDataRootForSelectedMode([\s\S]*?)!macroend/)?.[1] ?? ''
    const pageHook = include.match(/!macro customPageAfterChangeDir([\s\S]*?)!macroend/)?.[1] ?? ''
    const header = include.match(/!macro customHeader([\s\S]*?)!macroend/)?.[1] ?? ''
    const selectedModeAt = machineProtection.indexOf('$installMode == "all"')
    const preserveMachineAt = machineProtection.indexOf(
      '!insertmacro preserveNestedDataRoot $perMachineInstallDirCache $perMachineDataBackup machine'
    )

    expect(init).not.toContain(
      '!insertmacro preserveNestedDataRoot $perMachineInstallDirCache $perMachineDataBackup machine'
    )
    expect(init).toMatch(
      /\$\{if\} \$\{Silent\}[\s\S]*!insertmacro protectMachineDataRootForSelectedMode/
    )
    expect(selectedModeAt).toBeGreaterThan(-1)
    expect(selectedModeAt).toBeLessThan(preserveMachineAt)
    expect(pageHook).toContain(
      '!define openScienceOriginalInstFilesPre ${MUI_PAGE_CUSTOMFUNCTION_PRE}'
    )
    expect(pageHook).toContain(
      '!define MUI_PAGE_CUSTOMFUNCTION_PRE protectNestedDataRootsForInstall'
    )
    expect(header).toContain('Call ${openScienceOriginalInstFilesPre}')
    expect(header).toContain('!insertmacro protectMachineDataRootForSelectedMode')
  })

  it('defers a shared machine-owned data root to the elevated inner installer', () => {
    // With matching HKCU/HKLM registrations, an unelevated assisted outer process may not be
    // allowed to rename a Program Files child. Probe the sibling directory non-destructively and
    // defer to the elevated inner .onInit when it is not writable, instead of aborting before UAC.
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    const probeAt = init.indexOf('GetTempFileName $R9 "$R2"')
    const preserveAt = init.indexOf(
      '!insertmacro preserveNestedDataRoot $perUserInstallDirCache $perUserDataBackup per-user'
    )

    expect(init).toContain('${andIfNot} ${UAC_IsAdmin}')
    expect(init).toContain('$perMachineInstallDirCache == $perUserInstallDirCache')
    expect(probeAt).toBeGreaterThan(-1)
    expect(probeAt).toBeLessThan(preserveAt)
    expect(init).toContain('Deferring shared data-folder protection to the elevated installer.')
  })

  it('normalizes registered Windows paths before testing whether they share a directory', () => {
    // NSIS string equality is already case-insensitive, but registry values for the same Windows
    // directory may differ by harmless trailing separators. Normalize both cached locations in
    // place before any shared-path branch so the UAC probe, backup aliasing, and handoff restore
    // all make the same decision.
    const normalizer =
      include.match(/Function normalizeRegisteredInstallPath([\s\S]*?)FunctionEnd/)?.[1] ?? ''
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    const normalizeMachineAt = init.indexOf(
      'Push $perMachineInstallDirCache\n  Call normalizeRegisteredInstallPath'
    )
    const normalizeUserAt = init.indexOf(
      'Push $perUserInstallDirCache\n  Call normalizeRegisteredInstallPath'
    )
    const firstSharedPathCheckAt = init.indexOf(
      '$perMachineInstallDirCache == $perUserInstallDirCache'
    )

    expect(normalizer).toContain('StrCmp $R1 "\\"')
    expect(normalizer).toContain('StrCmp $R1 "/"')
    expect(normalizeMachineAt).toBeGreaterThan(-1)
    expect(normalizeUserAt).toBeGreaterThan(-1)
    expect(normalizeMachineAt).toBeLessThan(firstSharedPathCheckAt)
    expect(normalizeUserAt).toBeLessThan(firstSharedPathCheckAt)
  })

  it('accepts a non-zero retry after the old executable was removed', () => {
    // The old assisted uninstaller can finish removing the application and still leak exit code 2.
    // Recovery already recognizes that result before retrying; it must make the same filesystem
    // check after the retry instead of showing a fatal dialog for a completed uninstall.
    const recovery =
      include.match(/!macro uninstallFailureRecoveryAt DIR([\s\S]*?)!macroend/)?.[1] ?? ''
    const afterRetry = recovery.slice(recovery.indexOf('ExecWait'))
    const removedCheck = '${FileExists} "${DIR}' + '\\' + '${APP_EXECUTABLE_FILENAME}"'

    expect(
      recovery.match(/\$\{FileExists\} "\$\{DIR\}\\\$\{APP_EXECUTABLE_FILENAME\}"/g) ?? []
    ).toHaveLength(2)
    expect(afterRetry.indexOf(removedCheck)).toBeGreaterThan(afterRetry.indexOf('${if} $R0 != 0'))
    expect(afterRetry.indexOf(removedCheck)).toBeLessThan(
      afterRetry.indexOf('MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0"')
    )
  })

  it('passes the install dir directly to native inventory with a directory-boundary match', () => {
    const processes = readRepoText('build/windows-install-processes.nsh')
    expect(include).toContain(
      '!insertmacro openScienceInstallProcesses "$somaProcessCleanupRoot" stop $0'
    )
    expect(include).not.toContain('$$env:SOMA_INSTALL_ROOT.TrimEnd')
    expect(include).not.toContain('$$args[0]')
    expect(processes).toContain('StrCpy $R2 "$R2\\"')
    expect(processes).toContain('QueryFullProcessImageNameW')
  })

  it('caches the per-user install location before the HKCU uninstall pass deletes it', () => {
    // A successful per-user uninstall deletes HKCU InstallLocation, so reading it inside the hook
    // — after the pass — always comes up empty in exactly the spurious-failure case the hook
    // exists for. customInit runs before any uninstall pass; the hook must consume its cached
    // value and fall back to the default fatal handling only when no per-user install was
    // registered at install start.
    expect(include).toMatch(/\$\{if\} \$perUserInstallDirCache == ""/)
    expect(include).toContain(
      '!insertmacro uninstallFailureRecoveryAt $perUserInstallDirCache $perUserDataBackup'
    )
    expect(include).toContain('!insertmacro uninstallFailureRecoveryAt $INSTDIR $R8')
    // The installer-only guard keeps the cache variables out of the separately compiled
    // uninstaller, where file-scope declarations would be unused and fail makensis warnings.
    const initHook = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(include).toMatch(
      /!ifndef BUILD_UNINSTALLER[\s\S]*Var perUserInstallDirCache[\s\S]*!macro customInit/
    )
    expect(initHook).toContain(
      'ReadRegStr $perUserInstallDirCache HKEY_CURRENT_USER "${INSTALL_REGISTRY_KEY}" InstallLocation'
    )
    // The hook itself must not re-read the registry after the pass — that pins the broken order.
    // (Comments may name the value while explaining; strip them before checking.)
    const hkcuHook = (
      include.match(/!macro customUnInstallCheckCurrentUser([\s\S]*?)!macroend/)?.[1] ?? ''
    )
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n')
    expect(hkcuHook).not.toContain('readReg')
    expect(hkcuHook).not.toContain('InstallLocation')
  })

  it('never references symbols declared only after handleUninstallResult is parsed', () => {
    // makensis treats unknown variables as errors (electron-builder builds with warnings as
    // errors): handleUninstallResult is parsed BEFORE uninstallOldVersion / CHECK_APP_RUNNING
    // declare their globals, so the hook body must stay self-contained. Comment lines are
    // stripped before checking — they may name the variables while explaining this.
    const code = include
      .split('\n')
      .filter((line) => !/^\s*#/.test(line))
      .join('\n')
    expect(code).not.toContain('$installationDir')
    expect(code).not.toContain('$uninstallerFileNameTemp')
    expect(code).not.toContain('$PowerShellPath')
    expect(code).not.toContain('$CmdPath')
    expect(code).not.toContain('$IsPowerShellAvailable')
    expect(code).not.toContain('IS_POWERSHELL_AVAILABLE')
    expect(code).not.toContain('KILL_PROCESS')
  })

  it('recreates only missing shortcuts and stages fallbacks for endpoint-security blocks', () => {
    // electron-builder's keepShortcuts path only renames an existing link. A machine whose
    // earlier install lost the Start-menu or desktop link must get it back on update, without
    // deleting a link the user has customized. Some managed endpoints reject
    // IShellLink::Save from an installer process even though a plain file copy into the same
    // shell folder succeeds, so the hook stages the link in TEMP and finally delegates to
    // a native Shell Link helper.
    const hook = include.match(/!macro customInstall\s+([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(hook).toContain('StrCpy $somaShortcutTarget "$INSTDIR\\${APP_EXECUTABLE_FILENAME}"')
    expect(hook).toContain('!insertmacro somaCreateMissingShortcut "$somaShortcutStartMenu"')
    expect(hook).toContain('!insertmacro somaCreateMissingShortcut "$somaShortcutDesktop"')
    expect(hook).toContain('somaCreateShortcutFallback')

    const create = include.match(/!macro somaCreateMissingShortcut([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(create).toContain('${ifNot} ${FileExists} "${LINK}"')
    expect(create).toContain('CreateShortCut "${LINK}" "$somaShortcutTarget"')
    expect(create).toContain('CreateShortCut "$somaShortcutTemp"')
    expect(create).toContain('CopyFiles /SILENT "$somaShortcutTemp" "${DIRECTORY}"')
    // Never delete a link that already exists: users may have customized its icon or target.
    expect(create).not.toContain('Delete "${LINK}"')
    expect(include).not.toContain('wscript.exe')
    expect(include).not.toContain('WScript.Shell')
    expect(include).toContain('create-shortcut --link "${LINK}"')

    const installLocationWrites =
      include.match(/WriteRegStr SHELL_CONTEXT "\$\{UNINSTALL_REGISTRY_KEY\}" InstallLocation/g) ??
      []
    expect(installLocationWrites).toHaveLength(1)
  })

  it('the installed electron-builder still inserts the customUnInstallCheck hooks', () => {
    // The recovery runs only if app-builder-lib's handleUninstallResult keeps inserting these two
    // macro names. electron-builder is a caret-ranged dependency, so a routine bump could rename
    // or drop the insertion points — the macros would compile into dead code while every
    // assertion above stays green. Guard the integration contract itself so such an upgrade
    // fails here instead of silently reverting to the fatal dialog.
    const installUtil = readFileSync(
      join(appBuilderLibRoot, 'templates/nsis/include/installUtil.nsh'),
      'utf8'
    )
    expect(installUtil).toContain('!ifmacrodef customUnInstallCheck')
    expect(installUtil).toContain('!insertmacro customUnInstallCheck')
    expect(installUtil).toContain('!ifmacrodef customUnInstallCheckCurrentUser')
    expect(installUtil).toContain('!insertmacro customUnInstallCheckCurrentUser')
  })

  it('the installed electron-builder still inserts customInit before the uninstall passes', () => {
    // The install-dir cache and data preservation only run if installer.nsi keeps inserting
    // customInit in .onInit, before the install section invokes either old uninstaller.
    const installerNsi = readFileSync(
      join(appBuilderLibRoot, 'templates/nsis/installer.nsi'),
      'utf8'
    )
    expect(installerNsi).toContain('!ifmacrodef customInit')
    expect(installerNsi).toContain('!insertmacro customInit')
    expect(installerNsi.indexOf('!insertmacro customInit')).toBeLessThan(
      installerNsi.indexOf('Section "install"')
    )
  })

  it('records actionable cleanup failure reasons in the NSIS detail log', () => {
    expect(include).toContain('Soma Notebook cleanup failure code=$0')
    for (const code of [
      'parent-path-unresolved',
      'backup-already-exists',
      'preserve-rename-failed',
      'restore-destination-exists',
      'restore-rename-failed'
    ]) {
      expect(include).toContain(`Soma data protection failure code=${code}`)
    }
  })
})

it('protects every re-created branded data folder before retrying the old uninstaller', () => {
  const include = readRepoText('build/installer.nsh')
  const recovery =
    include.match(/!macro uninstallFailureRecoveryAt DIR[\s\S]*?!macroend/)?.[0] ?? ''
  for (const name of ['OpenScience', 'Open-Science', 'Soma']) {
    expect(recovery).toMatch(
      new RegExp('!insertmacro preserveRetryDataRoot[^\\n]+ ' + name + '(?:\\n|$)')
    )
    expect(recovery).toMatch(
      new RegExp('!insertmacro restoreRetryDataRoot[^\\n]+ ' + name + '(?:\\n|$)')
    )
  }
  expect(recovery.indexOf('!insertmacro preserveRetryDataRoot')).toBeLessThan(
    recovery.indexOf('ExecWait')
  )
  expect(recovery.indexOf('!insertmacro restoreRetryDataRoot')).toBeGreaterThan(
    recovery.indexOf('ExecWait')
  )
})

describe('installer nested data-root uninstall guard', () => {
  const include = readRepoText('build/installer.nsh')
  const customUninstall = include.match(/!macro customUnInstall([\s\S]*?)!macroend/)?.[1] ?? ''
  const manualUninstall = customUninstall.slice(
    customUninstall.indexOf('!insertmacro extractWindowsUninstallHelper')
  )

  it('blocks a manual uninstall when known or configured data lives inside the installation', () => {
    const guardAt = manualUninstall.indexOf('program-data-paths')
    const updateHandoffAt = manualUninstall.indexOf('update-handoff')
    expect(manualUninstall.indexOf('${ifNot} ${isUpdated}')).toBeGreaterThan(-1)
    expect(guardAt).toBeGreaterThan(-1)
    expect(guardAt).toBeLessThan(updateHandoffAt)
    expect(manualUninstall).toContain(
      'windows-uninstall-helper.exe" program-data-paths --install-path "$INSTDIR" --output "$PLUGINSDIR\\program-data-paths.txt" --max-line-length 1024 --reject-inside'
    )
    for (const folder of ['Soma', 'OpenScience', 'Open-Science']) {
      expect(manualUninstall).toContain(`$INSTDIR\\${folder}\\*.*`)
    }
    // Helper errors (including a malformed settings.json) fail closed with the same block/exit code.
    expect(manualUninstall).toContain('StrCmp $0 "0" somaUninstallDataPathsChecked')
    expect(manualUninstall).toContain('StrCmp $0 "3" somaUninstallDataFound')
    expect(manualUninstall).toContain(
      'Soma data protection failure code=resolve-configured-data-locations'
    )
  })

  it('uses a non-zero silent exit code and keeps the interactive message guarded', () => {
    const blockedAt = manualUninstall.indexOf('${if} $R9 == "1"')
    const silentAt = manualUninstall.indexOf('${ifNot} ${Silent}', blockedAt)
    const messageAt = manualUninstall.indexOf('MessageBox', silentAt)
    const exitAt = manualUninstall.indexOf('SetErrorLevel 2', messageAt)
    const quitAt = manualUninstall.indexOf('Quit', exitAt)
    expect(blockedAt).toBeGreaterThan(-1)
    expect(silentAt).toBeGreaterThan(blockedAt)
    expect(messageAt).toBeGreaterThan(silentAt)
    expect(exitAt).toBeGreaterThan(messageAt)
    expect(quitAt).toBeGreaterThan(exitAt)
    expect(manualUninstall.indexOf('Quit', quitAt + 1)).toBe(-1)
  })

  it('refuses an upgrade when settings still configure a custom root inside the installation', () => {
    const rejectMacro =
      include.match(/!macro rejectUnpreservedNestedDataRoot DIR([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(rejectMacro).toContain('program-data-paths')
    expect(rejectMacro).toContain('--reject-inside')
    expect(rejectMacro).toContain('configured-data-root-inside-install')
    expect(rejectMacro).toContain('resolve-configured-data-locations')
    expect(rejectMacro).toContain('StrCpy $dataProtectionFailed "1"')
    expect(rejectMacro.indexOf('SetErrorLevel')).toBe(-1)
    const machineProtection =
      include.match(/!macro protectMachineDataRootForSelectedMode([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(machineProtection).toContain(
      '!insertmacro rejectUnpreservedNestedDataRoot $perMachineInstallDirCache'
    )
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''
    expect(init).toContain('!insertmacro rejectUnpreservedNestedDataRoot $perUserInstallDirCache')
  })

  it('clears updater downloads and legacy runtime caches only on a real uninstall', () => {
    const hook = include.match(/!macro customUnInstall([\s\S]*?)!macroend/)?.[1] ?? ''
    const removal = hook.indexOf('RMDir /r "$LOCALAPPDATA\\soma-updater"')
    const runtimeCache = hook.indexOf('windows-uninstall-helper.exe" runtime-cache')
    const guard = hook.lastIndexOf('${ifNot} ${isUpdated}', removal)
    const guardEnd = hook.indexOf('${endif}', removal)

    expect(removal).toBeGreaterThan(-1)
    expect(removal).toBeLessThan(runtimeCache)
    expect(guard).toBeGreaterThan(-1)
    expect(removal).toBeLessThan(guardEnd)

    const helper = readRepoText('build/windows-uninstall-helper.cs')
    expect(helper).toContain('addRoot(Path.Combine(profile, @".soma\\runtime"));')
    expect(helper).toContain('Path.Combine(profile, @".soma\\settings.json")')
  })
})

describe.skipIf(!nsisCompiler)('NSIS update receipt protocol', () => {
  it.each(['valid', 'surrounded', 'duplicate', 'missing', 'invalid', 'legacy'])(
    'publishes correlated receipts for %s operation arguments',
    (scenario) => {
      const root = mkdtempSync(join(tmpdir(), 'nsis-receipt-'))
      try {
        const identity = [process.env.USERDOMAIN, process.env.USERNAME].filter(Boolean).join('\\')
        const acl = spawnSync(
          'icacls.exe',
          [
            root,
            '/inheritance:r',
            '/grant:r',
            `${identity}:(OI)(CI)F`,
            '*S-1-5-18:(OI)(CI)F',
            '*S-1-5-32-544:(OI)(CI)F'
          ],
          { encoding: 'utf8', windowsHide: true, timeout: 10_000 }
        )
        expect(acl.status, acl.stderr || acl.stdout).toBe(0)
        const operation = '00000000-0000-4000-8000-000000000001'
        const install = join(root, 'install')
        const executable = join(root, 'probe.exe')
        const handoffRoot = join(root, 'Open-Science', 'UpdateHandoffs')
        const directory = join(handoffRoot, operation)
        mkdirSync(directory, { recursive: true })
        mkdirSync(install)
        writeFileSync(
          join(directory, 'request.json'),
          scenario === 'legacy'
            ? JSON.stringify({
                schema: 1,
                operationId: operation,
                parentPid: 1234,
                applicationPath: join(install, 'soma.exe'),
                installerPath: executable
              })
            : '{}'
        )
        if (scenario === 'legacy') {
          writeFileSync(join(directory, 'handoff.receipt'), `${operation}\r\nhandoff\r\n`)
        }
        const projectRoot = join(root, 'project')
        const helper = join(
          projectRoot,
          'out',
          'windows-installer',
          'x64',
          'windows-uninstall-helper.exe'
        )
        createRequire(import.meta.url)('../build/compile-windows-uninstall-helper.cjs')(helper, [
          'OPEN_SCIENCE_HELPER_TEST_SEAMS'
        ])
        const include = readFileSync(join(repoRoot, 'build/windows-update-handoff.nsh'), 'utf8')
        const redirected = include.replaceAll(
          '"$APPDATA\\Open-Science\\UpdateHandoffs"',
          `"${handoffRoot}"`
        )
        expect(redirected).not.toBe(include)
        const includeDirective = readFileSync(join(repoRoot, 'build/installer.nsh'), 'utf8').match(
          /^!include .*windows-update-handoff\.nsh"\r?$/m
        )?.[0]
        expect(includeDirective).toBeDefined()
        writeFileSync(join(root, 'windows-update-handoff.nsh'), redirected)
        const source = join(root, 'probe.nsi')
        writeFileSync(
          source,
          `\uFEFFUnicode true
!define BUILD_RESOURCES_DIR "${root}"
!define PROJECT_DIR "${projectRoot}"
!define APP_64
!include "${join(repoRoot, 'build/windows-uninstall-helper.nsh')}"
${includeDirective}
!include "LogicLib.nsh"
!include "FileFunc.nsh"
Name "Isolated update receipt regression"
OutFile "${executable}"
RequestExecutionLevel user
SilentInstall silent
Var installMode
!insertmacro defineUpdateReceiptFunctions
Section
StrCpy $installMode "current"
StrCpy $INSTDIR "${install}"
Call initializeUpdateReceipts
Push "installing"
Call writeUpdateReceipt
Push "installed"
Call writeUpdateReceipt
Push "failed"
Call writeUpdateReceipt
SectionEnd
`
        )
        const compile = spawnSync(nsisCompiler!, ['/V2', source], {
          encoding: 'utf8',
          timeout: 30_000
        })
        expect(compile.status, compile.stderr || compile.stdout).toBe(0)
        // Exercise the actual patched updater's argument transport, including its surrounding flags.
        const { NsisUpdater } = require('electron-updater/out/NsisUpdater')
        let args: string[] = []
        expect(
          NsisUpdater.prototype.doInstall.call(
            {
              installerPath: executable,
              openScienceUpdateOperation: operation,
              spawnLog: async (_file: string, values: string[]) => {
                args = values
              },
              dispatchError: (error: Error) => {
                throw error
              }
            },
            { isSilent: false, isForceRunAfter: true }
          )
        ).toBe(true)
        if (scenario === 'surrounded') args.push('/S', '--unused=value with spaces')
        if (scenario === 'duplicate') args.push(`--open-science-update-operation=${operation}`)
        if (scenario === 'missing') args = []
        if (scenario === 'invalid') args = ['--open-science-update-operation=../outside']
        if (scenario === 'legacy') args = ['--updated', '/S', '--force-run']
        const execution = spawnSync(executable, args, {
          encoding: 'utf8',
          env: { ...process.env, OPEN_SCIENCE_HELPER_TEST_APPDATA: root },
          timeout: 30_000
        })
        expect(execution.status, execution.stderr || execution.stdout).toBe(0)
        for (const stage of ['accepted', 'installing', 'installed', 'failed']) {
          const receipt = join(directory, `${stage}.receipt`)
          const valid = scenario === 'valid' || scenario === 'surrounded' || scenario === 'legacy'
          expect(existsSync(receipt)).toBe(valid)
          if (valid) expect(readFileSync(receipt, 'utf8')).toBe(`${operation}\r\n${stage}\r\n`)
        }
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
  )
})

describe('installer card', () => {
  const nsh = readFileSync(join(repoRoot, 'build/installer.nsh'), 'utf8')
  const card = readFileSync(join(repoRoot, 'build/installer-ui/card.cpp'), 'utf8')

  it('embeds the card and drives it through the state and command files', () => {
    expect(nsh).toContain('installer-ui\\card.exe')
    expect(nsh).toContain('FileWrite $0 "p|1"')
    expect(nsh).toContain('!insertmacro somaCardInit')
    expect(nsh).toContain('!insertmacro somaCardStart')
    expect(nsh).toContain('!insertmacro somaCardDone')
    expect(nsh).toContain('SetSilent silent')
  })

  it('never opens the card for a silent or updated run', () => {
    const start = nsh.indexOf('!macro somaCardInit')
    const end = nsh.indexOf('!macro somaCardStart')
    const block = nsh.slice(start, end)
    expect(block).toContain('${if} ${Silent}')
    expect(block).toContain('${orIf} ${isUpdated}')
  })

  it('reads the chosen install directory without losing non-ASCII paths', () => {
    expect(nsh).toContain('FileReadUTF16LE')
    expect(nsh).toContain('StrCpy $INSTDIR $somaCardDir')
  })

  it('keeps the manual installer to one simple card and launches automatically', () => {
    expect(card).not.toContain('PickFolder')
    expect(card).not.toContain('选择安装位置')
    expect(card).toContain('finish|launch')
    expect(card).toContain('正在打开 Soma')
    expect(nsh).not.toContain('customCheckAppRunning_kill')
  })
})
