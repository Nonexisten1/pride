import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

export function liveServer({ origin, medusa, interval = 4000 }) {
  const server = createServer((_, res) => res.writeHead(404).end())
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 })
  server.on('upgrade', (req, stream, head) => {
    const reject = () => stream.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    if (!origin || req.headers.origin !== origin || !req.url.startsWith('/chat-live')) return reject()
    const company = new URL(req.url, origin).searchParams.get('company')
    if (company !== null && !/^pco_[a-z0-9]+$/i.test(company)) return reject()
    const key = company ? 'pride_user=' : 'pride_customer='
    const token = req.headers.cookie?.split(/;\s*/).find(pair => pair.startsWith(key))?.slice(key.length)
    if (!token || !/^[\w.-]+$/.test(token)) return reject()
    const path = company ? `/admin/portal/companies/${company}/chat/read` : '/portal/chat/read'
    sockets.handleUpgrade(req, stream, head, socket => {
      let previous, timer
      socket.on('error', () => socket.terminate())
      socket.on('close', () => clearTimeout(timer))
      async function sync() {
        if (socket.readyState !== 1) return
        try {
          const response = await fetch(new URL(path, medusa), {
            headers: { authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(6000),
          })
          if (!response.ok) return socket.close([401,403,404].includes(response.status) ? 1008 : 1011)
          const state = JSON.stringify(await response.json())
          if (socket.readyState !== 1) return
          if (state !== previous) socket.send(state)
          else socket.ping()
          previous = state
          timer = setTimeout(sync, interval)
        } catch { socket.close(1011) }
      }
      void sync()
    })
  })
  return server
}
