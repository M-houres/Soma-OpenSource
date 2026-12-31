import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error The repository's JavaScript evidence reader has no declaration file.
import { createConsumerDependencyReader } from '../../scripts/ci/consumer-retirement.mjs'
// @ts-expect-error The repository's JavaScript boundary checker has no declaration file.
import { boundaryViolations, dependencyLayer } from '../../scripts/ci/module-relationships.mjs'
import { loadModuleImpactManifest } from '../../scripts/ci/load-module-impact.mjs'

type Graph = Map<string, Set<string>>
const projectRoot = resolve(import.meta.dirname, '../..')

function cycles(graph: Graph): string[] {
  const visited = new Set<string>()
  const active = new Set<string>()
  const stack: string[] = []
  const found = new Set<string>()
  function visit(source: string): void {
    visited.add(source)
    active.add(source)
    stack.push(source)
    for (const target of [...(graph.get(source) ?? [])].sort()) {
      if (!visited.has(target)) visit(target)
      else if (active.has(target)) {
        // Rotate to the lexicographically smallest member so the reported cycle does not depend
        // on which node the traversal happened to enter it from.
        const loop = stack.slice(stack.indexOf(target))
        const pivot = loop.indexOf([...loop].sort()[0])
        const rotated = [...loop.slice(pivot), ...loop.slice(0, pivot)]
        found.add([...rotated, rotated[0]].join(' -> '))
      }
    }
    stack.pop()
    active.delete(source)
  }
  for (const source of [...graph.keys()].sort()) if (!visited.has(source)) visit(source)
  return [...found].sort()
}

// The owner-level runtime graph is aggregated far more coarsely than the file graph: a single
// import between two owners can create hundreds of elementary cycles. Enumerating those cycles is
// combinatorially explosive (the 1.6.0 graph exhausts a 4 GiB heap), and DFS sampling depends on
// traversal order, so it reports a different subset whenever a file is added. Strongly connected
// components are canonical and linear-time: a module can only participate in a cycle when it
// shares an SCC with another module, so exact membership catches every new or removed cycle group
// without depending on visit order.
function cyclicSccs(graph: Graph): string[][] {
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const onStack = new Set<string>()
  const stack: string[] = []
  const components: string[][] = []
  let next = 0
  function connect(node: string): void {
    index.set(node, next)
    low.set(node, next)
    next += 1
    stack.push(node)
    onStack.add(node)
    for (const target of [...(graph.get(node) ?? [])].sort()) {
      if (!index.has(target)) {
        connect(target)
        low.set(node, Math.min(low.get(node)!, low.get(target)!))
      } else if (onStack.has(target)) {
        low.set(node, Math.min(low.get(node)!, index.get(target)!))
      }
    }
    if (low.get(node) !== index.get(node)) return
    const component: string[] = []
    let member: string
    do {
      member = stack.pop()!
      onStack.delete(member)
      component.push(member)
    } while (member !== node)
    if (component.length > 1) components.push(component.sort())
  }
  for (const node of [...graph.keys()].sort()) if (!index.has(node)) connect(node)
  return components.sort((left, right) => left[0].localeCompare(right[0]))
}

function hostGraphs(overrides: Record<string, string> = {}): {
  structural: Graph
  runtimeModules: Graph
  consumerModules: Graph
  violations: string[]
} {
  const files = new Set<string>(
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
      cwd: projectRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024
    })
      .split('\0')
      .filter((path) => path && existsSync(resolve(projectRoot, path)))
  )
  const contents = new Map<string, string>()
  const read = (path: string): string | undefined => {
    if (Object.hasOwn(overrides, path)) return overrides[path]
    if (!files.has(path)) return undefined
    if (!contents.has(path)) contents.set(path, readFileSync(resolve(projectRoot, path), 'utf8'))
    return contents.get(path)
  }
  const manifest = loadModuleImpactManifest(resolve(projectRoot, 'scripts/ci/module-impact.json'))
  const owners = new Map<string, string>(
    Object.entries(manifest.modules).flatMap(([id, module]) =>
      module.ownerPaths.map((path: string) => [path, id] as [string, string])
    )
  )
  const production = new Set(
    [...files]
      .filter(
      (path) =>
        /^src\/(?:main|renderer|shared)\/.*\.[cm]?[jt]sx?$/.test(path) &&
        !/\.(test|spec)\.|\/(?:__tests__|__fixtures__|test-fixtures|test-support|test-utils)\/|(?:^|[/._-])(?:test|spec)[-_.](?:support|fixtures|helpers)/.test(
          path
        ) &&
        owners.get(path) !== 'renderer_test_utils'
      )
      .sort()
  )
  const runtimeEdges = Object.entries(JSON.parse(read('scripts/ci/module-runtime-consumers.json')!))
  const structuralReader = createConsumerDependencyReader({ files, read }, runtimeEdges)
  const runtimeReader = createConsumerDependencyReader({ files, read }, runtimeEdges, {
    runtimeOnly: true
  })
  const structural: Graph = new Map()
  const boundaryEdges: Graph = new Map()
  const runtimeModules: Graph = new Map()
  for (const path of production) {
    boundaryEdges.set(path, structuralReader.dependencies(path).paths)
    structural.set(
      path,
      new Set(
        [...structuralReader.dependencies(path).paths].filter((target) => production.has(target))
      )
    )
    const owner = owners.get(path)
    if (!owner) throw new Error(`Missing host owner: ${path}`)
    const targets = runtimeModules.get(owner) ?? new Set<string>()
    for (const target of runtimeReader.dependencies(path).paths) {
      const targetOwner = owners.get(target)
      if (production.has(target) && targetOwner && targetOwner !== owner) targets.add(targetOwner)
    }
    runtimeModules.set(owner, targets)
  }
  const consumerModules: Graph = new Map(
    Object.entries(manifest.modules).map(([id, module]) => [
      id,
      new Set<string>(module.consumerModules)
    ])
  )
  return {
    structural,
    runtimeModules,
    consumerModules,
    violations: [
      ...boundaryViolations(boundaryEdges, manifest.modules),
      ...[...production]
        .filter((path) => dependencyLayer(path) === 'foundation')
        .flatMap((path) => {
          const inspect = createConsumerDependencyReader({ files, read }, runtimeEdges, {
            staticOnly: true
          })
          return inspect(path, new Set()).complete
            ? []
            : [`${path}: pure foundation has opaque dependencies`]
        })
    ]
  }
}

describe('host dependency layers', () => {
  it('checks resolved package and preload targets outside the host cycle graph', () => {
    const graphs = hostGraphs({
      'src/shared/in-flight-promise.ts': "import '@aipoch/diagnostics'",
      'src/shared/bootstrap.ts': "import '../preload/index'"
    })
    expect(graphs.violations).toEqual(
      expect.arrayContaining([
        expect.stringContaining('src/shared/in-flight-promise.ts -> packages/diagnostics/'),
        expect.stringContaining('src/shared/bootstrap.ts -> src/preload/index.ts')
      ])
    )
  }, 180_000)

  it('detects indirect cycles as well as reciprocal imports', () => {
    expect(
      cycles(
        new Map([
          ['contract', new Set(['service'])],
          ['service', new Set(['composition'])],
          ['composition', new Set(['contract'])]
        ])
      )
    ).toEqual(['composition -> contract -> service -> composition'])
    expect(
      cycles(
        new Map([
          ['composition', new Set(['service'])],
          ['service', new Set(['contract'])],
          ['contract', new Set()]
        ])
      )
    ).toEqual([])
  })

  // Whole-repository parsing needs headroom under coverage on shared CI runners.
  it('keeps type contracts, runtime module dependencies and test routing acyclic', () => {
    const graphs = hostGraphs()
    expect(
      graphs.violations,
      'foundation, contract, composition and public-interface boundaries'
    ).toEqual([])
    expect(
      cycles(graphs.structural),
      'production imports including types and registered dynamic edges'
    ).toEqual([])
    // Module-owner runtime edges are coarser than file-level imports: the structural graph above
    // stays acyclic and boundary violations stay empty, but 129 of 228 owners sit in one accepted
    // runtime SCC that predates 1.6.0, alongside one two-owner SCC. Compare exact membership so a
    // module joining or leaving a cycle group, or a new cycle group appearing, fails the build,
    // while the accepted debt can only ratchet down.
    const runtimeBaselinePath = resolve(projectRoot, 'scripts/ci/host-runtime-scc-baseline.json')
    const runtimeSccs = cyclicSccs(graphs.runtimeModules)
    if (process.env.SOMA_UPDATE_RUNTIME_SCC_BASELINE === '1') {
      writeFileSync(
        runtimeBaselinePath,
        `${JSON.stringify(
          {
            schemaVersion: 2,
            kind: 'soma-host-runtime-scc-baseline',
            rationale:
              'Module-owner runtime edges are coarser than file-level imports. The structural graph is acyclic and boundary violations are zero; the accepted SCCs below predate 1.6.0. Regenerate with SOMA_UPDATE_RUNTIME_SCC_BASELINE=1, then review the diff so the accepted debt can only ratchet down.',
            recordedAt: new Date().toLocaleDateString('sv-SE'),
            sccs: runtimeSccs
          },
          null,
          2
        )}\n`,
        'utf8'
      )
    }
    const runtimeBaseline = JSON.parse(readFileSync(runtimeBaselinePath, 'utf8')) as {
      schemaVersion: number
      sccs: string[][]
    }
    expect(runtimeBaseline.schemaVersion).toBe(2)
    expect(
      runtimeSccs,
      'runtime dependencies between module owners (accepted baseline in scripts/ci/host-runtime-scc-baseline.json)'
    ).toEqual(runtimeBaseline.sccs)
    expect(cycles(graphs.consumerModules), 'consumer test routing').toEqual([])
  }, 180_000)
})
