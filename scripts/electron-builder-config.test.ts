import { readFileSync, statSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { copyFiles, FileMatcher } from 'app-builder-lib/out/fileMatcher'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'

import {
  WSL2_BASH_PREVIEW_MANIFEST,
  matchesWsl2BashPreviewManifest
} from '../src/shared/wsl2-preview-manifest'

import {
  WINDOWS_CACHE_DANGEROUS_RIGHT_NAMES,
  WINDOWS_CACHE_TRUSTED_OWNER_SIDS
} from '@aipoch/environment'

const readText = (relativePath: string): string =>
  readFileSync(join(process.cwd(), relativePath), 'utf8').replace(/\r\n?/g, '\n')

describe('macOS native privacy purpose descriptions', () => {
  it.each([
    'NSDesktopFolderUsageDescription',
    'NSDocumentsFolderUsageDescription',
    'NSDownloadsFolderUsageDescription',
    'NSNetworkVolumesUsageDescription',
    'NSRemovableVolumesUsageDescription',
    'NSLocalNetworkUsageDescription'
  ])('provides a purpose for %s in the app Info.plist configuration', (key) => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      mac?: { extendInfo?: Record<string, unknown> }
    }

    expect(config.mac?.extendInfo?.[key]).toEqual(expect.stringMatching(/\S/))
  })
})

describe('electron-builder local evidence exclusion', () => {
  it('keeps repository tooling and prior CLI artifacts out while retaining runtime resources', async () => {
    const config = load(readFileSync('electron-builder.yml', 'utf8')) as { files: string[] }
    const root = await mkdtemp(join(tmpdir(), 'desktop-cli-artifacts-'))
    const source = join(root, 'source')
    const destination = join(root, 'packaged')
    const applicationFiles = [
      'out/main/index.js',
      'out/renderer/index.html',
      'out/web/index.html',
      'resources/notebook/python_loop.py',
      'resources/skills/skill-creator/scripts/utils.js',
      'resources/specialists/seed-catalog.json',
      'resources/specialists/seed-packages/public-clinical-survey-specialist-1.0.1.zip',
      'resources/guides/wsl2.html'
    ]
    const cliArtifacts = [
      'out/cli-artifacts/open-science-0.37.0-win32-x64.zip',
      'out/cli-artifacts/win32-x64.json',
      'out/cli-artifacts/.archive-fixture/backend/index.cjs',
      'dist-bench-normal/Soma-1.6.2-win-x64-setup.exe',
      'dist-bench-normal/win-unpacked/resources/app.asar'
    ]
    const developmentFiles = [
      'scripts/stage-backend.mjs',
      'test/fixtures/paper.pdf',
      'e2e/fixtures/data.csv',
      'docs/design.md',
      'release-notes/v0.37.0.md',
      'patches/dependency.patch',
      'resources/specialists/clinical-data-interoperability-specialist/specialist.json',
      'prisma/schema.prisma',
      'out/stale-standalone-20261029/backend/index.cjs',
      'out/browser-tests/playwright-report/index.html',
      'out/standalone/package.json'
    ]
    try {
      for (const file of [...applicationFiles, ...cliArtifacts, ...developmentFiles]) {
        const target = join(source, file)
        await mkdir(join(target, '..'), { recursive: true })
        await writeFile(target, file)
      }
      await copyFiles([
        new FileMatcher(source, destination, (value) => value, ['**/*', ...config.files])
      ])
      for (const file of applicationFiles)
        expect(await readFile(join(destination, file), 'utf8')).toBe(file)
      for (const file of [...cliArtifacts, ...developmentFiles])
        await expect(readFile(join(destination, file))).rejects.toMatchObject({ code: 'ENOENT' })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('packages the Windows backend as one archive plus its native unpacked helpers', () => {
    const config = load(readFileSync('electron-builder.yml', 'utf8')) as {
      extraResources: Array<{ from: string; to: string }>
      win: { extraResources: Array<{ from: string; to: string }> }
    }

    expect(config.extraResources).not.toContainEqual({ from: 'out/standalone', to: 'backend' })
    expect(config.win.extraResources).toContainEqual({
      from: 'out/desktop-backend/backend.asar',
      to: 'backend.asar'
    })
    expect(config.win.extraResources).toContainEqual({
      from: 'out/desktop-backend/backend.asar.unpacked',
      to: 'backend.asar.unpacked'
    })
    expect(config.win.extraResources).toContainEqual({
      from: 'out/desktop-backend/backend.asar.unpacked/node_modules',
      to: 'backend.asar.unpacked/node_modules'
    })
  })

  it('declares the native PDF worker imports as production dependencies', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8'))
    for (const dependency of [
      'fontkit',
      '@embedpdf/pdfium',
      'pdf-lib',
      '@huggingface/transformers'
    ])
      expect(manifest.dependencies[dependency]).toEqual(expect.stringMatching(/\S/))
  })

  it('excludes local papers and traces while preserving application and translation resources', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      files: string[]
      asarUnpack: string[]
    }
    // Match the builder's default inclusion for an exclusion-only files list.
    const filter = new FileMatcher(process.cwd(), process.cwd(), (value) => value, [
      '**/*',
      ...config.files
    ]).createFilter()
    for (const directory of [
      'docs/internal',
      'docs/superpowers',
      'test-results',
      'playwright-report',
      'blob-report',
      'coverage',
      '$d',
      '.open-science-test-runtime',
      'local',
      '.dev-isolate',
      '.hallmark',
      '.scratch',
      '.superpowers',
      '.artifacts',
      '.worktree/other-checkout'
    ]) {
      // Exclude the directory itself so the packager never traverses private evidence.
      expect(filter(join(process.cwd(), directory), { isDirectory: () => true } as Stats)).toBe(
        false
      )
      for (const file of ['paper.pdf', 'nested/model.onnx', 'trace.zip', 'screenshot.png'])
        expect(
          filter(join(process.cwd(), directory, file), { isDirectory: () => false } as Stats)
        ).toBe(false)
    }
    for (const file of [
      'out/main/index.js',
      'out/renderer/index.html',
      'out/web/index.html',
      'resources/pdf-translation-local/worker.mjs',
      'resources/notebook/python_loop.py',
      'node_modules/@aipoch/credential-identity-probe-native/build/Release/credential_secret',
      'node_modules/@aipoch/diagnostics/dist/node.js',
      'node_modules/i18next/index.js',
      'node_modules/electron-updater/out/main.js',
      'package.json',
      'LICENSE'
    ])
      expect(filter(join(process.cwd(), file), { isDirectory: () => false } as Stats)).toBe(true)
    for (const directory of [
      'packages/pdf-structure',
      'packages/pdf-translation',
      'packages/skills',
      'node_modules/@prisma/client',
      'node_modules/.prisma',
      'node_modules/prisma',
      'node_modules/typescript',
      'node_modules/tiktoken',
      'node_modules/js-tiktoken',
      'node_modules/web-tree-sitter',
      'node_modules/openchemlib',
      'node_modules/citeme-engine-wasm',
      'node_modules/@aipoch/pdf-structure',
      'node_modules/@aipoch/pdf-translation',
      'node_modules/@huggingface/transformers',
      'node_modules/onnxruntime-node',
      'node_modules/onnxruntime-web',
      'node_modules/pdfjs-dist',
      'node_modules/sharp',
      'node_modules/@img/sharp-darwin-arm64',
      'node_modules/@napi-rs/canvas',
      'node_modules/fontkit',
      'node_modules/pdf-lib',
      'node_modules/@embedpdf/pdfium',
      'node_modules/@anthropic-ai/claude-agent-sdk',
      'node_modules/@agentclientprotocol/claude-agent-acp'
    ]) {
      expect(filter(join(process.cwd(), directory), { isDirectory: () => true } as Stats)).toBe(
        false
      )
      expect(
        filter(join(process.cwd(), directory, 'index.js'), { isDirectory: () => false } as Stats)
      ).toBe(false)
    }
  })
})

describe('electron-builder native image processing', () => {
  it.each(['tmp/fixture-build/node.exe', 'tmp/fixture-trace.log', 'docs/internal/fixture-plan.md'])(
    'keeps local-only %s out of the packaged application',
    (relativePath) => {
      const root = process.cwd()
      const config = load(readFileSync(join(root, 'electron-builder.yml'), 'utf8')) as {
        files?: string[]
      }
      const matcher = new FileMatcher(root, root, (pattern) => pattern, config.files)
      if (matcher.containsOnlyIgnore()) matcher.prependPattern('**/*')
      const filter = matcher.createFilter()
      const file = statSync(join(root, 'package.json'))

      expect(filter(join(root, relativePath), file)).toBe(false)
      expect(filter(join(root, 'out/main/index.js'), file)).toBe(true)
    }
  )

  it('keeps desktop native helpers while business dependencies live only in the backend', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      asarUnpack?: string[]
    }

    expect(config.asarUnpack).not.toContain('node_modules/sharp/**')
    expect(config.asarUnpack).toContain(
      'node_modules/@aipoch/credential-identity-probe-native/build/Release/credential_*'
    )
    expect(config.asarUnpack).toContain(
      'node_modules/@aipoch/process-tree-native/build/Release/*.node'
    )
  })

  it('ships the Notebook network sandbox helpers for every supported platform', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      files?: string[]
      win?: { extraResources?: Array<{ from: string; to: string }> }
      mac?: { extraResources?: Array<{ from: string; to: string }> }
      linux?: { extraResources?: Array<{ from: string; to: string }> }
    }

    expect(config.files).toContain('!node_modules/@aipoch/notebook-network-sandbox{,/**/*}')
    expect(config.files).toContain('!packages{,/**/*}')
    expect(config.win?.extraResources).toContainEqual({
      from: 'packages/notebook-network-sandbox/vendor/windows/${arch}/notebook-appcontainer-host.exe',
      to: 'notebook-network-sandbox/windows/${arch}/notebook-appcontainer-host.exe'
    })
    expect(config.win?.extraResources).toContainEqual({
      from: 'packages/notebook-network-sandbox/vendor/wsl2/manifest.json',
      to: 'notebook-network-sandbox/wsl2/manifest.json'
    })
    expect(config.mac?.extraResources).toContainEqual({
      from: 'resources/bin/mac/${arch}/micromamba',
      to: 'micromamba'
    })
    expect(config.linux?.extraResources).toContainEqual({
      from: 'resources/bin/linux/${arch}/micromamba',
      to: 'micromamba'
    })
    expect(config.linux?.extraResources).toContainEqual({
      from: 'build/deb-cli-launcher',
      to: 'open-science-cli'
    })
  })

  it('keeps Micromamba staging binaries out of the asar and unpacked duplicate tree', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      files?: string[]
      asarUnpack?: string[]
    }

    expect(config.files).toContain('!resources/bin{,/**/*}')
    expect(config.asarUnpack).toContain('resources/**')
    expect(config.asarUnpack).toContain('!resources/bin{,/**/*}')
  })

  it('excludes generated case caches and local interpreter state from both resource trees', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      files?: string[]
      asarUnpack?: string[]
    }
    const filter = new FileMatcher(process.cwd(), process.cwd(), (value) => value, [
      '**/*',
      ...(config.files ?? [])
    ]).createFilter()

    for (const generated of [
      'resources/cases/example/1.0.0/data/cache/source.json',
      'resources/cases/example/1.0.0/workflow/__pycache__/run.cpython-313.pyc',
      'resources/cases/example/1.0.0/.pytest_cache/v/cache/nodeids',
      'resources/skills/example/.venv/bin/python',
      'resources/skills/example/node_modules/demo/index.js'
    ])
      expect(filter(join(process.cwd(), generated), { isDirectory: () => false } as Stats)).toBe(
        false
      )
    // Cases are delivered from Ops after an explicit claim; even their non-cache files must not
    // be present in the installer. Keep a runtime skill manifest as the positive control so this
    // test still proves the resource tree itself remains packageable.
    expect(
      filter(join(process.cwd(), 'resources/cases/example/1.0.0/data/manifest.yaml'), {
        isDirectory: () => false
      } as Stats)
    ).toBe(false)
    expect(
      filter(join(process.cwd(), 'resources/skills/manifest.json'), {
        isDirectory: () => false
      } as Stats)
    ).toBe(true)
    for (const pattern of [
      '!resources/**/data/cache{,/**/*}',
      '!resources/**/{.git,.ipynb_checkpoints,.pytest_cache,.venv,__pycache__,node_modules,venv}{,/**/*}',
      '!resources/**/*.{pyc,pyo}'
    ]) {
      expect(config.files).toContain(pattern)
      expect(config.asarUnpack).toContain(pattern)
    }
  })
})

describe('WSL2 Bash Preview resource compatibility', () => {
  it('keeps the packaged manifest identical to the main-process certification contract', () => {
    const packagedManifest = JSON.parse(
      readFileSync(
        join(
          process.cwd(),
          'packages',
          'notebook-network-sandbox',
          'vendor',
          'wsl2',
          'manifest.json'
        ),
        'utf8'
      )
    )

    expect(packagedManifest).toEqual(WSL2_BASH_PREVIEW_MANIFEST)
  })

  it('uses a resource compatibility contract independent of application releases', () => {
    expect(WSL2_BASH_PREVIEW_MANIFEST).not.toHaveProperty('appVersion')
    expect(matchesWsl2BashPreviewManifest(WSL2_BASH_PREVIEW_MANIFEST)).toBe(true)
  })

  it.each([
    null,
    {},
    { ...WSL2_BASH_PREVIEW_MANIFEST, schemaVersion: -1 },
    { ...WSL2_BASH_PREVIEW_MANIFEST, assets: [] },
    { ...WSL2_BASH_PREVIEW_MANIFEST, assets: [...WSL2_BASH_PREVIEW_MANIFEST.assets, 'unknown'] },
    { ...WSL2_BASH_PREVIEW_MANIFEST, appVersion: 'old-release' }
  ])('rejects incompatible resource metadata: %j', (manifest) => {
    expect(matchesWsl2BashPreviewManifest(manifest)).toBe(false)
  })
})

describe('electron-builder Windows targets', () => {
  it('extracts a clean install directly while retaining the safe upgrade copy path', () => {
    const extract = readFileSync(
      join(
        process.cwd(),
        'node_modules',
        'app-builder-lib',
        'templates',
        'nsis',
        'include',
        'extractAppPackage.nsh'
      ),
      'utf8'
    )
    const macro = extract.match(/!macro extractUsing7za FILE\n([\s\S]*?)\n!macroend/)?.[1] ?? ''
    const direct = macro
      .slice(macro.indexOf('extractUsing7za_direct:'), macro.indexOf('extractUsing7za_copy:'))
      .trim()
    const copy = macro
      .slice(macro.indexOf('extractUsing7za_copy:'), macro.indexOf('DoneExtract7za:'))
      .trim()

    expect(macro).toContain(
      'IfFileExists "$INSTDIR\\${APP_EXECUTABLE_FILENAME}" extractUsing7za_copy extractUsing7za_direct'
    )
    expect(direct).toContain('SetOutPath "$INSTDIR"')
    expect(direct).toContain('Nsis7z::Extract "${FILE}"')
    expect(direct).toContain('IfFileExists "$INSTDIR\\${APP_EXECUTABLE_FILENAME}" DoneExtract7za')
    expect(direct).toContain('MessageBox MB_OK|MB_ICONEXCLAMATION "$(decompressionFailed)"')
    expect(direct).not.toContain('CopyFiles')
    expect(copy).toContain('CreateDirectory "$PLUGINSDIR\\7z-out"')
    expect(copy).toContain('CopyFiles /SILENT "$PLUGINSDIR\\7z-out\\*" $OUTDIR')
  })

  it('ships only the uninstallable NSIS package for durable AppContainer resources', () => {
    const rawConfig = readText('electron-builder.yml')
    const config = load(rawConfig) as {
      nsis?: { oneClick?: boolean; perMachine?: boolean; allowElevation?: boolean }
    }
    const windowsConfig = rawConfig.match(/^win:\n([\s\S]*?)(?=^[^\s#])/m)?.[1]

    expect(windowsConfig).toBeDefined()
    expect(windowsConfig).toMatch(/^\s+- nsis\s*$/m)
    expect(windowsConfig).not.toMatch(/^\s+- zip\s*$/m)
    expect(config.nsis).toMatchObject({
      oneClick: true,
      runAfterFinish: false,
      perMachine: false,
      allowElevation: false
    })
    expect(config.nsis?.license).toBeUndefined()
    expect(config.nsis?.allowToChangeInstallationDirectory).toBeUndefined()
    expect(readText('build/installer.nsh')).toContain('StrCpy $isForceCurrentInstall "1"')
  })

  it('clears stale background runtimes after upgrade without killing the update helper', () => {
    const include = readText('build/installer.nsh')
    const processes = readText('build/windows-install-processes.nsh')
    const config = load(readText('electron-builder.yml')) as {
      nsis?: { guid?: string }
    }
    const customInstall = include.match(/!macro customInstall\n([\s\S]*?)!macroend/)?.[1]

    expect(config.nsis?.guid).toBe('687a68f8-8cd6-554d-985c-409a375369d8')
    expect(customInstall).toContain('${if} $somaHadPreviousInstallation == "1"')
    expect(customInstall).toContain('Uninstall\\5606f3d1-6b53-591f-811f-77f2ccd73b14')
    expect(customInstall).toContain('Call terminateInstallDirectoryProcesses')
    expect(customInstall).toContain('StrCpy $somaProcessCleanupRoot "$INSTDIR"')
    expect(customInstall).toContain('Call releaseInstallerTempOnInstallVolume')
    expect(customInstall).toContain('Call launchInstalledApp')
    expect(include).toContain('!include "${BUILD_RESOURCES_DIR}\\windows-install-processes.nsh"')
    expect(include).not.toContain('Get-CimInstance')
    expect(processes).toContain('CreateToolhelp32Snapshot')
    expect(processes).toContain('QueryFullProcessImageNameW')
    expect(processes).toContain('TerminateProcess')
    expect(processes).toContain('StrCpy $R2 "$R2\\"')
  })

  it('checks free space natively and skips the upgrade sweep on a fresh install', () => {
    const include = readText('build/installer.nsh')
    const init = include.match(/!macro customInit([\s\S]*?)!macroend/)?.[1] ?? ''

    expect(init).toContain('${DriveSpace} "$R1:\\" "/D=F /S=G" $R2')
    expect(include).toContain('!include "FileFunc.nsh"')
    expect(init).not.toContain('Get-PSDrive')
    expect(init).toContain('StrCpy $somaHadPreviousInstallation "0"')
    expect(init).toContain('StrCpy $somaHadPreviousInstallation "1"')
    expect(init).toContain('Call prepareInstallerTempOnInstallVolume')
    expect(include).toContain('Function prepareInstallerTempOnInstallVolume')
    expect(include).toContain('Function releaseInstallerTempOnInstallVolume')
    expect(include).toContain('Using same-volume installer temp')
  })

  it('owns one-click launch after update cleanup and TEMP restoration', () => {
    const include = readText('build/installer.nsh')
    const handoff = readText('build/windows-update-handoff.nsh')
    const helper = readText('build/windows-uninstall-helper.cs')
    const customInstall = include.match(/!macro customInstall\n([\s\S]*?)!macroend/)?.[1] ?? ''
    const launch = include.match(/Function launchInstalledApp([\s\S]*?)FunctionEnd/)?.[1] ?? ''
    const prepareTemp =
      include.match(/Function prepareInstallerTempOnInstallVolume([\s\S]*?)FunctionEnd/)?.[1] ?? ''
    const releaseTemp =
      include.match(/Function releaseInstallerTempOnInstallVolume([\s\S]*?)FunctionEnd/)?.[1] ?? ''
    const releaseAt = customInstall.indexOf('Call releaseInstallerTempOnInstallVolume')
    const launchAt = customInstall.indexOf('Call launchInstalledApp')

    expect(include).toContain('Var somaInstallerTempRoot')
    expect(prepareTemp).toContain('GetCurrentProcessId')
    expect(prepareTemp).toContain('SetEnvironmentVariable(t, t)i ("TEMP"')
    expect(releaseTemp).toContain('RMDir /r "$somaInstallerTempRoot"')
    expect(launch).toContain('${ifNot} ${Silent}')
    expect(launch).toContain('${orIf} ${isForceRun}')
    expect(launch).toContain('ExecShell "open"')
    expect(launch).toContain('--updated')
    expect(launch).toContain('--open-science-update-operation=$updateOperation')
    expect(handoff).toContain('resolve-update-operation')
    expect(handoff).toContain('--installer-path "$EXEPATH"')
    expect(handoff).toContain('--handoff-root "$R5"')
    expect(handoff).toContain('extractWindowsUninstallHelper')
    expect(helper).toContain('ResolveUpdateOperation')
    expect(helper).toContain('handoff.receipt')
    expect(releaseAt).toBeGreaterThan(-1)
    expect(launchAt).toBeGreaterThan(releaseAt)
  })

  it('ships and invokes the owned managed-runtime cache cleanup on uninstall', () => {
    const config = readText('electron-builder.yml')
    const include = readText('build/installer.nsh')
    const helper = readText('build/windows-uninstall-helper.cs')

    expect(config).toContain('from: build/windows-runtime-cache-uninstall.ps1')
    expect(config).toContain('include: build/installer.nsh')
    expect(include).toContain('windows-uninstall-helper.nsh')
    expect(include).toContain('extractWindowsUninstallHelper')
    const customUninstall = include.match(/!macro customUnInstall\n([\s\S]*?)!macroend/)?.[1]
    expect(customUninstall).toContain('windows-uninstall-helper.exe')
    expect(customUninstall).toContain('runtime-cache')
    expect(customUninstall).not.toContain('powershell.exe')
    const signer = readText('build/sign-windows.cjs')
    expect(signer).toContain('compileWindowsUninstallHelper(helper)')
    expect(signer).toContain("'windows-uninstall-helper.exe'")
    expect(signer).toContain('context.packager.signIf(helper)')
    expect(helper).toContain('.open-science-cache.json')
    expect(helper).toContain('CompactCacheLeaf')
    expect(helper).toContain('WorkingCacheLeaf')
    expect(helper).toContain('TrustedManagedParent')
    expect(helper).toContain('NoReparsePointInPath')
    expect(helper).toContain('.open-science-temp.json')
    for (const sid of WINDOWS_CACHE_TRUSTED_OWNER_SIDS) {
      expect(helper).toContain('"' + sid + '"')
    }
    expect(helper).toContain('const FileSystemRights writeMask')
    for (const right of [
      'Write',
      'Delete',
      'DeleteSubdirectoriesAndFiles',
      'ChangePermissions',
      'TakeOwnership'
    ]) {
      expect(WINDOWS_CACHE_DANGEROUS_RIGHT_NAMES).toContain(right)
      expect(helper).toContain(`FileSystemRights.${right}`)
    }
    expect(helper).toContain('Directory.Delete')
  })

  it('ships and enforces owned Notebook AppContainer cleanup on uninstall', () => {
    const config = readText('electron-builder.yml')
    const include = readText('build/installer.nsh')
    const processes = readText('build/windows-install-processes.nsh')
    const helper = readText('build/windows-uninstall-helper.cs')

    expect(config).toContain('from: build/windows-notebook-sandbox-uninstall.ps1')
    expect(include).toContain('windows-uninstall-helper.exe')
    expect(include).toContain('notebook-sandbox')
    expect(include).toContain('${ifNot} ${isUpdated}')
    expect(include).toContain('notebookSandboxCleanupComplete')
    expect(include).toContain('The uninstall was stopped so the cleanup can be retried.')
    expect(helper).toContain('WindowsArgument')
    expect(helper).toContain('HostArguments')
    expect(helper).toContain('OPEN_SCIENCE_E2E_STORAGE_ROOT')
    expect(helper).toContain('prepare-remove')
    expect(helper).toContain('finish-remove')
    expect(helper).toContain('WindowsBuiltInRole.Administrator')
    expect(helper).toContain('NotebookInstallationId = "0f3cd2a44c3d4e4e9f1e2a5b"')
    expect(helper).toContain('Verb = "runas"')
    expect(include).toContain('!insertmacro openScienceInstallProcesses "$INSTDIR" stop $0')
    expect(include).not.toContain('Get-CimInstance -ClassName Win32_Process')
    expect(processes).toContain('QueryFullProcessImageNameW')
    expect(processes).toContain('TerminateProcess')
    expect(processes).toContain('StrCpy $R2 "$R2\\"')
    expect(include).not.toContain('taskkill /F /IM "notebook-appcontainer-host.exe"')
  })

  it('does not claim a Windows publisher while packages remain unsigned', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      win?: { publisherName?: string; verifyUpdateCodeSignature?: boolean }
    }

    expect(config.win?.publisherName).toBeUndefined()
    expect(config.win?.verifyUpdateCodeSignature).toBeUndefined()
  })
})

describe('electron-builder Linux desktop identity', () => {
  it('keeps Electron and the installed launcher on the same desktop name', () => {
    const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      name: string
      desktopName: string
    }
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      linux?: { executableName?: string; syncDesktopName?: boolean }
    }
    const desktopBaseName = packageJson.desktopName.replace(/\.desktop$/, '')
    const executableName = config.linux?.executableName ?? packageJson.name

    expect(config.linux?.syncDesktopName).toBe(true)
    expect(desktopBaseName).toBe(executableName)
  })

  it('declares bubblewrap as a deb runtime dependency', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      deb?: { depends?: string[] }
    }

    expect(config.deb?.depends).toContain('bubblewrap')
  })
})

describe('electron-builder macOS icons', () => {
  it('uses Icon Composer for the app and signs the legacy-icon DMG container', () => {
    const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
      mac?: { icon?: string; darkModeSupport?: boolean }
      dmg?: { icon?: string; sign?: boolean }
    }

    expect(config.mac?.icon).toBe('build/icon.icon')
    expect(config.mac?.darkModeSupport).toBe(true)
    expect(config.dmg?.icon).toBe('build/icon.icns')
    expect(config.dmg?.sign).toBe(true)

    const iconComposer = JSON.parse(
      readFileSync(join(process.cwd(), 'build', 'icon.icon', 'icon.json'), 'utf8')
    ) as {
      'fill-specializations'?: Array<{ appearance?: string }>
      groups?: Array<{
        layers?: Array<{ 'fill-specializations'?: Array<{ appearance?: string }> }>
      }>
    }
    expect(iconComposer['fill-specializations']?.some((item) => item.appearance === 'dark')).toBe(
      true
    )
    expect(
      iconComposer.groups?.some((group) =>
        group.layers?.some((layer) =>
          layer['fill-specializations']?.some((item) => item.appearance === 'dark')
        )
      )
    ).toBe(true)
  })
})

it('registers .science as a viewable document without changing the per-user installer', () => {
  const config = load(readFileSync(join(process.cwd(), 'electron-builder.yml'), 'utf8')) as {
    win: {
      fileAssociations: {
        ext: string
        role: string
        mimeType: string
        name: string
        description: string
      }[]
    }
    mac: { fileAssociations: { name: string }[] }
    linux: { fileAssociations: { name: string }[] }
    nsis: { perMachine: boolean; allowElevation: boolean }
  }
  expect(config.win.fileAssociations).toContainEqual(
    expect.objectContaining({
      ext: 'science',
      role: 'Viewer',
      mimeType: 'application/x-open-science-session'
    })
  )
  expect(config.win.fileAssociations[0]).toMatchObject({
    name: 'Soma Research Session',
    description: 'Soma Research Session package'
  })
  expect(config.mac.fileAssociations[0].name).toBe('Soma Research Session')
  expect(config.linux.fileAssociations[0].name).toBe('Soma Research Session')
  expect(config.nsis).toMatchObject({ perMachine: false, allowElevation: false })
})
