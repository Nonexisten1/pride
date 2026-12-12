import { test } from 'bun:test'
import assert from 'node:assert/strict'
import { visibleReceipts } from '../src/lib/chat'

test('only visible unread messages in an active tab are marked', () => {
  const entries = [{ isIntersecting: true, intersectionRatio: 0.1, target: { dataset: { unread: 'one' } } },
    { isIntersecting: true, intersectionRatio: 0, target: { dataset: { unread: 'edge' } } },
    { isIntersecting: false, intersectionRatio: 0, target: { dataset: { unread: 'hidden' } } }]
  assert.deepEqual(visibleReceipts(entries, 'hidden'), [])
  assert.deepEqual(visibleReceipts(entries, 'visible'), ['one'])
})
