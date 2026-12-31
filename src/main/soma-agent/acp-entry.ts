import { Readable, Writable } from 'node:stream'

import { ndJsonStream } from '@agentclientprotocol/sdk'

import { SOMA_AGENT_ACP_ARG } from '../mcp-server-args'
import { createSomaAgentAcpApp } from './acp'

export { SOMA_AGENT_ACP_ARG }

export const runSomaAgentAcp = async (argv: readonly string[]): Promise<void> => {
  const index = argv.indexOf(SOMA_AGENT_ACP_ARG)
  if (index < 0 || index !== argv.length - 2) throw new Error('Invalid Soma Agent arguments')
  const directory = argv[index + 1]
  if (!directory) throw new Error('Missing Soma Agent storage directory')
  const owner = createSomaAgentAcpApp(directory)
  const connection = owner.app.connect(
    ndJsonStream(
      Writable.toWeb(process.stdout) as WritableStream<Uint8Array>,
      Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>
    )
  )
  try {
    await connection.closed
  } finally {
    await owner.dispose()
  }
}
