'use strict'
/* eslint-disable @typescript-eslint/explicit-function-return-type, @typescript-eslint/no-require-imports */

// This preload is inherited by every Node child of the Electron test process. It activates only
// for scripts inside a Project's workflow/ or data/ directory, so app-owned IPC and agent traffic
// keep their real transports. A case that silently falls back to a live API is recorded as blocked
// and fails the run instead of producing network-dependent "success".
const { appendFileSync } = require('node:fs')

const script = (() => {
  try {
    return require.main?.filename || process.argv[1] || ''
  } catch {
    return process.argv[1] || ''
  }
})()
const normalizedScript = script.replaceAll('\\', '/')
const logPath = process.env.SOMA_E2E_CASE_NETWORK_LOG
const record = (event, details = {}) => {
  if (!logPath) return
  try {
    appendFileSync(
      logPath,
      `${JSON.stringify({ event, pid: process.pid, script, ...details })}\n`,
      'utf8'
    )
  } catch {
    // The guard's job is to deny the connection. Logging must not mask that denial.
  }
}

const isCaseScript = /\/projects\/[^/]+\/(?:workflow|data)\//i.test(normalizedScript)
record('loaded', { matched: isCaseScript })
if (!isCaseScript) return

record('armed')

// Cancellation tests need a stable active-run window without weakening the production runner.
// This fixture-only delay applies once per case script process, after the guard is armed and
// before the workflow executes. Keep it synchronous so module imports cannot bypass the window.
const requestedDelayMs = Number.parseInt(process.env.SOMA_E2E_CASE_STEP_DELAY_MS || '0', 10)
if (Number.isFinite(requestedDelayMs) && requestedDelayMs > 0) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, requestedDelayMs)
}

let selfTesting = true
const deny = (operation) => {
  if (!selfTesting) record('blocked', { operation })
  const error = new Error(`E2E case network guard denied ${operation}.`)
  error.code = 'ENETUNREACH'
  throw error
}

const net = require('node:net')
const tls = require('node:tls')
const dns = require('node:dns')
const http = require('node:http')
const https = require('node:https')

net.Socket.prototype.connect = function () {
  return deny('net.Socket.connect')
}
net.createConnection = function () {
  return deny('net.createConnection')
}
net.connect = function () {
  return deny('net.connect')
}
tls.connect = function () {
  return deny('tls.connect')
}
tls.createConnection = function () {
  return deny('tls.createConnection')
}
for (const method of ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveAny']) {
  if (typeof dns[method] === 'function') {
    dns[method] = function () {
      return deny(`dns.${method}`)
    }
  }
  if (dns.promises && typeof dns.promises[method] === 'function') {
    dns.promises[method] = async function () {
      return deny(`dns.promises.${method}`)
    }
  }
}
for (const method of ['request', 'get']) {
  if (typeof http[method] === 'function') {
    http[method] = function () {
      return deny(`http.${method}`)
    }
  }
  if (typeof https[method] === 'function') {
    https[method] = function () {
      return deny(`https.${method}`)
    }
  }
}
globalThis.fetch = async function () {
  return deny('fetch')
}
if (typeof globalThis.WebSocket === 'function') {
  globalThis.WebSocket = class DeniedWebSocket {
    constructor() {
      deny('WebSocket')
    }
  }
}

// Positive control: prove the replacement is active in this process. Port 9 is a local discard
// port; the guard must reject the request before Node opens any socket.
try {
  https.request('http://127.0.0.1:9/guard-self-test')
  record('self-test-failed', { reason: 'https.request returned instead of being denied' })
} catch (error) {
  record(error?.code === 'ENETUNREACH' ? 'self-test-enforced' : 'self-test-failed', {
    reason: error instanceof Error ? error.message : String(error)
  })
} finally {
  selfTesting = false
}
