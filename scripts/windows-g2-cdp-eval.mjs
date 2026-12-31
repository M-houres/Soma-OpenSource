const port = Number(process.argv[2] ?? 9222)
const expression = Buffer.from(process.argv[3] ?? '', 'base64').toString('utf8')

if (!expression) {
  throw new Error('Expression base64 is required.')
}

const targets = await fetch(`http://127.0.0.1:${port}/json`).then((response) => response.json())
const page = targets.find((target) => target.type === 'page' && target.title === 'Soma')
if (!page) {
  throw new Error('Soma CDP page target not found.')
}

const socket = new WebSocket(page.webSocketDebuggerUrl)
const timeout = setTimeout(() => {
  console.error('CDP evaluation timed out.')
  process.exit(2)
}, 15_000)

socket.addEventListener('open', () => {
  socket.send(
    JSON.stringify({
      id: 1,
      method: 'Runtime.evaluate',
      params: {
        expression,
        returnByValue: true,
        awaitPromise: true,
        userGesture: true
      }
    })
  )
})

socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data))
  if (message.id !== 1) return
  clearTimeout(timeout)
  const result = message.result?.result
  if (message.result?.exceptionDetails) {
    console.error(JSON.stringify(message.result.exceptionDetails, null, 2))
    process.exit(1)
  }
  console.log(JSON.stringify(result?.value ?? result, null, 2))
  socket.close()
})
