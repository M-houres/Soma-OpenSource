import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

const runWorker = async (workerPath: string): Promise<number[]> => {
  const directory = await mkdtemp(join(tmpdir(), 'translation-worker-'))
  try {
    const model = join(directory, '模型 # identity.onnx')
    // ONNX IR 8 / opset 13: Identity(x: float[3]) -> y: float[3]. No downloaded weights.
    await writeFile(
      model,
      Buffer.from(
        'CAg6RwoQCgF4EgF5IghJZGVudGl0eRIRcGFja2FnZWQtaWRlbnRpdHlaDwoBeBIKCggIARIECgIIA2IPCgF5EgoKCAgBEgQKAggDQgQKABAN',
        'base64'
      )
    )
    const worker = pathToFileURL(workerPath).href
    // EOF lets the actual worker finish its request loop. Its unmodified ONNX configuration
    // remains available in the child; no mocks or test-only wasmPaths overrides are used.
    const result = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `
          try {
            await import(${JSON.stringify(worker)});
            const ort = globalThis[Symbol.for('onnxruntime')];
            const session = await ort.InferenceSession.create(${JSON.stringify(model)}, {
              executionProviders: ['wasm']
            });
            try {
              const output = await session.run({
                x: new ort.Tensor('float32', new Float32Array([2, 4, 8]), [3])
              });
              console.log(JSON.stringify(Array.from(output.y.data)));
            } finally {
              await session.release();
            }
          } catch (error) {
            console.error(error.message);
            process.exitCode = 1;
          }
        `
      ],
      { input: '', encoding: 'utf8', windowsHide: true, timeout: 30_000 }
    )
    expect(result.error).toBeUndefined()
    expect(result.status, result.stderr).toBe(0)
    return JSON.parse(result.stdout.trim())
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

it('runs real WASM inference with the source local translation worker configuration', async () => {
  await expect(runWorker(resolve('resources/pdf-translation-local/worker.mjs'))).resolves.toEqual([
    2, 4, 8
  ])
}, 40_000)

// Packaging verification runs after stage:backend:desktop. The staged worker must resolve its bare
// imports from out/standalone/node_modules, which is the exact module boundary shipped to users.
const stagedWorker = resolve('out/standalone/resources/pdf-translation-local/worker.mjs')
it.runIf(existsSync(stagedWorker))(
  'runs real WASM inference from the staged desktop backend',
  async () => {
    await expect(runWorker(stagedWorker)).resolves.toEqual([2, 4, 8])
  },
  40_000
)
