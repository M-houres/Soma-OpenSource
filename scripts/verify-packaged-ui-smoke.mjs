/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { _electron as electron } from 'playwright'

const appDirectory = resolve(process.argv[2] ?? 'dist/win-unpacked')
const root = await mkdtemp(join(tmpdir(), 'soma-packaged-ui-smoke-'))
const profile = join(root, 'profile')
const configRoot = join(root, 'config')
await mkdir(profile, { recursive: true })
await mkdir(configRoot, { recursive: true })

const SHELL_MARKER = /开始构建你的研究|有什么能帮你吗/
const WINDOW_WAIT_MS = 120_000

// Soma opens a single main window. Playwright can still expose auxiliary pages first, so the smoke
// check follows the window that actually renders the app shell instead of assuming page #1 is the
// product surface.
const waitForAppShell = async (application) => {
  const deadline = Date.now() + WINDOW_WAIT_MS
  let candidate
  while (Date.now() < deadline) {
    const open = application.windows().filter((page) => !page.isClosed())
    candidate = open.at(-1) ?? candidate
    if (candidate) {
      const text = await candidate
        .evaluate(() => document.body?.innerText?.slice(0, 2000) ?? '')
        .catch(() => '')
      if (SHELL_MARKER.test(text)) return candidate
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 500))
  }
  throw new Error('The application window never rendered the Soma home surface.')
}

let application
let applicationPid
try {
  application = await electron.launch({
    executablePath: join(appDirectory, 'Soma.exe'),
    args: [],
    env: {
      ...process.env,
      SOMA_USER_DATA: profile,
      OPEN_SCIENCE_CONFIG_ROOT: configRoot
    },
    timeout: 120_000
  })
  try {
    applicationPid = application.process()?.pid
  } catch {
    applicationPid = undefined
  }
  const page = await waitForAppShell(application)
  const state = await page.evaluate(() => ({
    bridge: typeof window.api,
    body: document.body.innerText.slice(0, 400)
  }))
  if (state.bridge !== 'object') {
    throw new Error(`Packaged renderer preload bridge is unavailable: window.api=${state.bridge}`)
  }
  if (state.body.includes('Soma 无法显示此页面')) {
    throw new Error('Packaged renderer shows the crash fallback instead of the app shell.')
  }
  if (process.env.SOMA_EXPECT_1_4_GATES === '1') {
    const gates = await page.evaluate(() => ({
      tasksNav: document.querySelector('[data-soma-nav-id="tasks"]') !== null,
      body: document.body.innerText
    }))
    if (gates.tasksNav) throw new Error('Scheduled tasks navigation is visible in the 1.4 build.')
    if (/定时任务|Scheduled tasks/.test(gates.body)) {
      throw new Error('Scheduled tasks copy is visible in the 1.4 build.')
    }
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        executable: join(appDirectory, 'Soma.exe'),
        title: await page.title(),
        bridge: state.bridge
      },
      null,
      2
    )
  )
} finally {
  if (application) {
    // A first run can still be provisioning a runtime when the check finishes. Closing politely
    // first keeps the normal shutdown path honest; the tree kill only runs if it does not settle.
    let exited = false
    await Promise.race([
      application
        .close()
        .then(() => {
          exited = true
        })
        .catch(() => {
          exited = true
        }),
      new Promise((resolveWait) => setTimeout(resolveWait, 15_000))
    ])
    if (!exited && applicationPid) {
      spawnSync('taskkill', ['/PID', String(applicationPid), '/T', '/F'], { stdio: 'ignore' })
    }
  }
  await rm(root, { recursive: true, force: true }).catch(() => undefined)
}
