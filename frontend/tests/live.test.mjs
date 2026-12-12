import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import WebSocket from 'ws'
import { liveServer } from '../src/live.mjs'

test('live socket refuses other origins and closes on revoked access', async () => {
  let authorized = true
  const api = createServer((req, res) => {
    if (req.url !== '/portal/chat/read' || req.headers.authorization !== 'Bearer test' || !authorized) {
      res.writeHead(403).end(); return
    }
    res.end(JSON.stringify({ unread: 2 }))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const server = liveServer({ origin:'https://example.test', medusa:`http://127.0.0.1:${api.address().port}`, interval:50 })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const connect = origin => new WebSocket(`ws://127.0.0.1:${server.address().port}/chat-live`, { origin, headers: {cookie:'pride_customer=test'} })
  try {
    const other = connect('https://other.example.test')
    const [error] = await once(other,'error')
    assert.match(error.message, /403/)
    const socket = connect('https://example.test')
    const [data] = await once(socket,'message')
    assert.deepEqual(JSON.parse(data.toString()), { unread: 2 })
    authorized = false
    const [code] = await once(socket,'close')
    assert.equal(code, 1008)
  } finally {
    server.close(); api.close()
  }
})
