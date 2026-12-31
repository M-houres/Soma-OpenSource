/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { builtinModules } from 'node:module'

export const isElectronPackage = (name) =>
  /^(?:electron(?:$|\/|-)|@electron(?:-toolkit)?\/)/.test(name)

const packageName = (specifier) =>
  specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]

// The desktop backend is compiled with esbuild's `packages: external` policy. Its metafiles record
// every package the emitted JavaScript can require, which is the authoritative runtime root set.
// Exporting roots this way keeps staging aligned with the build instead of copying every dependency
// declared by the monorepo (including renderer, desktop and test-only packages).
export function backendRuntimeRoots(metafiles, extraRoots = []) {
  const roots = new Set(extraRoots)
  for (const meta of metafiles) {
    for (const output of Object.values(meta.outputs ?? {})) {
      for (const item of output.imports ?? []) {
        if (
          !item.external ||
          item.path.startsWith('node:') ||
          builtinModules.includes(item.path) ||
          item.path.startsWith('.') ||
          item.path.startsWith('/')
        )
          continue
        const name = packageName(item.path)
        if (name && !isElectronPackage(name)) roots.add(name)
      }
    }
  }
  return [...roots].sort()
}

// Claude always uses the detected executable; Prisma's optional peers generate clients at build time.
export const isBackendRuntimeDependency = (name, parentName) =>
  !name.startsWith('@anthropic-ai/claude-agent-sdk-') &&
  // The local PDF worker injects onnxruntime-web through Symbol.for('onnxruntime') before loading
  // Transformers. The package still imports onnxruntime-node at module scope, but never selects it.
  // A small API-compatible stub replaces the 64 MiB native binding at staging time.
  !(parentName === '@huggingface/transformers' && name === 'onnxruntime-node') &&
  !(parentName === '@prisma/client' && ['prisma', 'typescript'].includes(name)) &&
  !(parentName === 'i18next' && name === 'typescript')

// Match Release's engine policy, including both supported Linux x64 OpenSSL 3 distributions.
export const prismaEngineFilenames = (platform = process.platform, arch = process.arch) => {
  if (!['x64', 'arm64'].includes(arch) || (platform === 'win32' && arch !== 'x64'))
    throw new Error(`Unsupported Prisma runtime platform: ${platform}/${arch}`)
  if (platform === 'darwin')
    return [`libquery_engine-darwin${arch === 'arm64' ? '-arm64' : ''}.dylib.node`]
  if (platform === 'win32') return ['query_engine-windows.dll.node']
  if (platform === 'linux')
    return arch === 'arm64'
      ? ['libquery_engine-linux-arm64-openssl-3.0.x.so.node']
      : [
          'libquery_engine-debian-openssl-3.0.x.so.node',
          'libquery_engine-rhel-openssl-3.0.x.so.node'
        ]
  throw new Error(`Unsupported Prisma runtime platform: ${platform}/${arch}`)
}
const independentBackendPackages = new Set([
  '@aipoch/agent-harness',
  '@aipoch/compute',
  '@aipoch/connector-builtins',
  '@aipoch/connector-core',
  '@aipoch/connector-mcp-client',
  '@aipoch/diagnostics',
  '@aipoch/environment',
  '@aipoch/notebook-analysis',
  '@aipoch/notebook-code-risk',
  '@aipoch/notebook-syntax',
  '@aipoch/pdf-structure',
  '@aipoch/pdf-translation',
  '@aipoch/providers',
  '@aipoch/literature-citations',
  '@aipoch/journal-catalog',
  '@aipoch/literature-discovery',
  '@aipoch/reproducibility',
  '@aipoch/literature-screening',
  '@aipoch/literature-library',
  '@aipoch/literature-reading',
  '@aipoch/durable-files',
  '@aipoch/resilient-download',
  '@aipoch/skills'
])

// node-gyp keeps compiler intermediates (e.g. *.o) in build/Release/obj.target. They are dead
// weight at runtime and, being unsigned Mach-O objects, break packaged signature verification —
// so dependency copies for the standalone backend must never include them.
export const isShippableDependencyPath = (relativePath) => {
  const parts = relativePath.split(/[\\/]/)
  return parts[0] !== 'node_modules' && parts[0] !== '.git' && !parts.includes('obj.target')
}

// esbuild inputs cover the entire reachable source/worker graph; outputs record actual external
// runtime imports after type erasure. Packaging independently walks every dependency and peer.
export function assertBackendImports(metafiles, dependencies) {
  for (const meta of metafiles) {
    for (const [source, input] of Object.entries(meta.inputs)) {
      for (const item of input.imports) {
        if (isElectronPackage(item.path))
          throw new Error(`Node backend imports Electron: ${source} -> ${item.path}`)
      }
    }
    for (const [output, value] of Object.entries(meta.outputs)) {
      for (const item of value.imports) {
        if (
          !item.external ||
          item.path.startsWith('node:') ||
          builtinModules.includes(item.path) ||
          item.path.startsWith('.')
        )
          continue
        const name = packageName(item.path)
        if (isElectronPackage(name))
          throw new Error(`Node backend imports Electron: ${output} -> ${name}`)
        if (!(name in dependencies))
          throw new Error(`Backend dependency must be declared for production: ${name}`)
      }
    }
  }
}

// Local file: dependencies are symlinks in development. Keep the independent packages' source/fixtures
// out of shipped runtimes, using its deliberately literal top-level npm files allowlist.
export function backendDependencyIncludes(
  manifest,
  relativePath,
  { platform = process.platform, arch = process.arch } = {}
) {
  const parts = relativePath.split(/[\\/]/)
  const top = parts[0]
  if (!isShippableDependencyPath(relativePath)) return false
  const name = manifest.name
  // The backend runs compiled JavaScript. Source maps are diagnostic-only, and type declarations
  // from ordinary third-party packages are build-time artifacts. Independent @aipoch packages
  // keep their published declaration files because their literal `files` allowlist owns that
  // contract.
  if (/\.map$/iu.test(relativePath)) return false
  if (/\.(?:d\.ts|d\.mts|d\.cts)$/iu.test(relativePath) && !independentBackendPackages.has(name))
    return false
  // TypeScript sources, package documentation and shipping fixtures are never loaded by the
  // compiled Node backend. Keep declaration files for the independent @aipoch packages above.
  if (/\.(?:ts|tsx|mts|cts)$/iu.test(relativePath)) {
    if (!/\.d\.(?:ts|mts|cts)$/iu.test(relativePath) || !independentBackendPackages.has(name))
      return false
  }
  // Independent packages declare their shipped prose through `files`; keep that boundary literal.
  if (/\.(?:md|markdown)$/iu.test(relativePath) && !independentBackendPackages.has(name))
    return false
  if (
    [
      'pdfjs-dist',
      '@huggingface/transformers',
      'onnxruntime-node',
      'onnxruntime-common',
      'onnxruntime-web',
      '@prisma/client',
      'pdf-lib'
    ].includes(name) &&
    relativePath.endsWith('.map')
  )
    return false
  // This generated client uses the native library engine, not WASM query engines/compilers.
  if (name === '@prisma/client' && /^runtime[\\/]query_(?:engine|compiler)_bg\./.test(relativePath))
    return false
  // Local inference explicitly selects CPU WASM; WebGPU/JSPI/Asyncify binaries are unused.
  if (
    name === 'onnxruntime-web' &&
    /^dist[\\/]ort-wasm-simd-threaded\.(?:jsep|jspi|asyncify)\.(?:mjs|wasm)$/.test(relativePath)
  )
    return false
  // Package exports use the minified builds; these parallel development bundles are never loaded.
  if (
    name === 'onnxruntime-web' &&
    /^dist[\\/]ort(?:\.(?:all|wasm|webgl|webgpu|jspi|node))?\.(?:mjs|js)$/.test(relativePath)
  )
    return false
  // The full tokenizer embeds its encodings in WASM; separate JSON/JS encoders belong to lite.
  if (name === 'tiktoken' && top === 'encoders') return false
  // xAI uses only the lightweight tokenizer and o200k_base, not the all-encoding entry point.
  if (name === 'js-tiktoken' && top === 'dist') {
    if (/^index\./.test(parts[1] ?? '')) return false
    if (parts[1] === 'ranks' && parts[2] && !parts[2].startsWith('o200k_base.')) return false
  }
  // Match the existing desktop PDF.js exclusions; extraction still needs legacy/build and font data.
  if (name === 'pdfjs-dist' && ['build', 'web', 'image_decoders', 'types'].includes(top))
    return false
  // Transformers imports the target native binding even when inference explicitly selects WASM.
  if (name === 'onnxruntime-node' && top === 'bin' && parts[1] === 'napi-v6') {
    if (parts[2] && parts[2] !== platform) return false
    if (parts[3] && parts[3] !== arch) return false
    // Linux npm installs download optional GPU providers; local translation selects WASM.
    if (/^libonnxruntime_providers_(?:cuda|tensorrt)\.so$/.test(parts[4] ?? '')) return false
  }
  if (!independentBackendPackages.has(manifest.name) || !top) return true
  if (
    !Array.isArray(manifest.files) ||
    manifest.files.some((path) => !/^[a-zA-Z0-9_.-]+$/.test(path))
  )
    throw new Error('Independent package staging requires literal top-level files entries.')
  return top === 'package.json' || manifest.files.includes(top)
}
