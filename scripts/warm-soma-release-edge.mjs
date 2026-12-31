/* eslint-disable @typescript-eslint/explicit-function-return-type */

// Warm the Soma installer into every reachable ESA cache cluster.
//
// Why this exists: the Shanghai origin is capped at roughly 12 Mbit/s. A cold ESA cluster
// therefore takes ~2.5 minutes to pull the 231 MB installer, and every visitor routed to that
// cluster pays that cost. Warming once per cluster turns the same download into 10-50 MB/s.
// `preload_caches` is not usable on the current plan (daily quota), so this script resolves the
// public edge addresses, groups them by ESA cache cluster and fetches the artifact once per
// cluster. Run it after every release and after any cache purge.
import { request as httpsRequest } from 'node:https'
import { createSocket } from 'node:dgram'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const argument = (name) => {
  const prefix = `--${name}=`
  return process.argv.find((value) => value.startsWith(prefix))?.slice(prefix.length)
}
const flag = (name) => process.argv.includes(`--${name}`)

const publicRelease = resolve(process.cwd(), 'website/data/public-release.json')
const defaultUrl = (() => {
  try {
    return JSON.parse(readFileSync(publicRelease, 'utf8')).source.installerUrl
  } catch {
    return null
  }
})()
const url = new URL(argument('url') ?? defaultUrl ?? '')
if (!url.hostname) {
  throw new Error('usage: warm-soma-release-edge.mjs [--url=https://.../installer.exe] [--min-mbps=5] [--dry-run] [--force]')
}
const dryRun = flag('dry-run')
const force = flag('force')
const seedAddresses = (argument('addresses') ?? '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean)
const rangeBytes = Number(argument('range-bytes') ?? String(8 * 1024 * 1024))
const resolvers = (argument('resolvers') ??
  '223.5.5.5,223.6.6.6,119.29.29.29,119.28.28.28,114.114.114.114,180.76.76.76,1.2.4.8,218.30.19.40,202.103.24.68,202.106.0.20,202.101.172.35,202.96.128.86,1.1.1.1')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean)

const mb = (bytes) => bytes / 1024 / 1024
const rate = (bytes, milliseconds) => (milliseconds > 0 ? mb(bytes) / (milliseconds / 1000) : 0)

const encodeName = (name) => {
  const labels = name.replace(/\.$/u, '').split('.')
  const parts = labels.map((label) => {
    const bytes = Buffer.from(label, 'ascii')
    return Buffer.concat([Buffer.from([bytes.length]), bytes])
  })
  return Buffer.concat([...parts, Buffer.from([0])])
}

// Minimal A-record client. The point is to ask many provincial resolvers, not to model DNS.
const queryA = (server, name, timeoutMs = 2500) =>
  new Promise((resolvePromise) => {
    const socket = createSocket('udp4')
    const id = Math.floor(Math.random() * 65535)
    const header = Buffer.alloc(12)
    header.writeUInt16BE(id, 0)
    header.writeUInt16BE(0x0100, 2)
    header.writeUInt16BE(1, 4)
    const packet = Buffer.concat([header, encodeName(name), Buffer.from([0, 1, 0, 1])])
    const finish = (value) => {
      clearTimeout(timer)
      try {
        socket.close()
      } catch {
        // The socket may already be closed by a timeout or an error.
      }
      resolvePromise(value)
    }
    const timer = setTimeout(() => finish([]), timeoutMs)
    socket.on('error', () => finish([]))
    socket.on('message', (message) => {
      try {
        if (message.readUInt16BE(0) !== id || message.readUInt16BE(2) & 0x000f) return finish([])
        const questions = message.readUInt16BE(4)
        const answers = message.readUInt16BE(6)
        let offset = 12
        const skipName = () => {
          while (offset < message.length) {
            const length = message[offset]
            if (length === 0) {
              offset += 1
              return
            }
            if ((length & 0xc0) === 0xc0) {
              offset += 2
              return
            }
            offset += length + 1
          }
        }
        for (let index = 0; index < questions; index += 1) {
          skipName()
          offset += 4
        }
        const addresses = []
        for (let index = 0; index < answers && offset + 10 <= message.length; index += 1) {
          skipName()
          const type = message.readUInt16BE(offset)
          const length = message.readUInt16BE(offset + 8)
          offset += 10
          if (type === 1 && length === 4) addresses.push([...message.subarray(offset, offset + 4)].join('.'))
          offset += length
        }
        finish(addresses)
      } catch {
        finish([])
      }
    })
    socket.send(packet, 53, server, (error) => {
      if (error) finish([])
    })
  })

const callEdge = (address, { method = 'GET', range, onData, timeoutMs = 600000 } = {}) =>
  new Promise((resolvePromise, rejectPromise) => {
    const headers = { Host: url.hostname, 'User-Agent': 'soma-edge-warm/1' }
    if (range) headers.Range = `bytes=${range[0]}-${range[1]}`
    const startedAt = Date.now()
    let received = 0
    let firstByteAt = null
    const req = httpsRequest(
      {
        host: address,
        port: 443,
        servername: url.hostname,
        rejectUnauthorized: true,
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        timeout: timeoutMs
      },
      (response) => {
        firstByteAt = Date.now()
        if (method === 'HEAD') {
          response.resume()
          response.on('end', () => resolvePromise({ status: response.statusCode, headers: response.headers, bytes: 0, milliseconds: 1 }))
          return
        }
        response.on('data', (chunk) => {
          received += chunk.length
          onData?.(received, startedAt)
        })
        response.on('end', () => {
          const finishedAt = Date.now()
          resolvePromise({
            status: response.statusCode,
            headers: response.headers,
            bytes: received,
            milliseconds: Math.max(1, finishedAt - (firstByteAt ?? startedAt))
          })
        })
      }
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', rejectPromise)
    req.end()
  })

const clusterOf = (headers) => /(?:^|[,\s])[^,\s]*?(cn\d+)/u.exec(String(headers.via ?? ''))?.[1] ?? null

const main = async () => {
  const answers = await Promise.all(resolvers.map((server) => queryA(server, url.hostname)))
  const addresses = [...new Set([...seedAddresses, ...answers.flat()])]
  if (addresses.length === 0) throw new Error(`no edge address resolved for ${url.hostname}`)

  const probed = await Promise.all(
    addresses.map(async (address) => {
      try {
        const response = await callEdge(address, { method: 'HEAD', timeoutMs: 10000 })
        return { address, cluster: clusterOf(response.headers), status: response.status }
      } catch {
        return { address, cluster: null, status: 0 }
      }
    })
  )
  const clusters = new Map()
  for (const entry of probed) {
    if (!entry.cluster || entry.status < 200 || entry.status >= 400) continue
    if (!clusters.has(entry.cluster)) clusters.set(entry.cluster, [])
    clusters.get(entry.cluster).push(entry.address)
  }
  if (clusters.size === 0) throw new Error('no ESA cache cluster identified')
  console.log(`edge ${url.hostname}${url.pathname}`)
  console.log(`resolved ${addresses.length} addresses across ${clusters.size} clusters: ${[...clusters.keys()].join(', ')}`)
  if (dryRun) return

  const failures = []
  for (const [cluster, members] of clusters) {
    const address = members[0]
    const head = await callEdge(address, { method: 'HEAD', timeoutMs: 10000 })
    const location = head.headers.location
    if (location && new URL(location, url).hostname !== url.hostname) {
      console.log(`${cluster.padEnd(8)} external origin (${new URL(location, url).hostname}), skip`)
      continue
    }
    const size = Number(head.headers['content-length'] ?? 0)
    if (!size) {
      failures.push(`${cluster}: missing content-length`)
      continue
    }
    // A PoP can hide several cache nodes behind one address, and they do not share a cache.
    // A head/tail spot check therefore says little about the next connection. Sample the head
    // only to skip obviously warm nodes; otherwise pull the whole object, which is the same
    // operation a real visitor performs.
    const sample = await callEdge(address, { range: [0, Math.min(rangeBytes, size) - 1] })
    const sampleRate = rate(sample.bytes, sample.milliseconds)
    console.log(`${cluster.padEnd(8)} ${address.padEnd(15)} sample ${sampleRate.toFixed(1).padStart(6)} MB/s`)
    if (!force && sampleRate >= 30) continue

    console.log(`${cluster.padEnd(8)} warming ${size} bytes`)
    let lastReport = 0
    const warm = await callEdge(address, {
      onData: (received) => {
        if (received - lastReport < 32 * 1024 * 1024) return
        lastReport = received
        console.log(`  ${cluster} ${mb(received).toFixed(0)} MB`)
      }
    })
    console.log(`${cluster.padEnd(8)} pulled ${mb(warm.bytes).toFixed(0)} MB in ${(warm.milliseconds / 1000).toFixed(0)}s (${rate(warm.bytes, warm.milliseconds).toFixed(2)} MB/s)`)
    if (warm.status >= 300 && warm.status < 400) {
      console.log(`${cluster.padEnd(8)} external origin on GET, skip`)
      continue
    }
    if (warm.status !== 200 || warm.bytes < size) {
      failures.push(`${cluster}: warm transfer incomplete (status ${warm.status}, ${warm.bytes}/${size})`)
      continue
    }
    const verified = await callEdge(address, { range: [0, Math.min(rangeBytes * 2, size) - 1] })
    const verifiedRate = rate(verified.bytes, verified.milliseconds)
    console.log(`${cluster.padEnd(8)} re-sample ${verifiedRate.toFixed(1)} MB/s`)
  }
  if (failures.length > 0) {
    console.error(`edge warm incomplete:\n${failures.map((value) => `  - ${value}`).join('\n')}`)
    process.exitCode = 1
  } else {
    console.log('warm attempt complete for every reachable cache cluster')
  }
}

await main()
