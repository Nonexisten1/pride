require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { queueDigests, chatMail } = require('../src/lib/chat-mail.ts')

test('only the worker holding the transaction lock schedules digests', async () => {
  for (const acquired of [false, true]) {
    let scheduled = 0
    await queueDigests({transaction: run => run({ raw: async sql => {
      if (sql.includes('pg_try_advisory_xact_lock')) return { rows: [{ acquired }] }
      assert.match(sql, /insert into portal_invitation_outbox/)
      scheduled++
    } })})
    assert.equal(scheduled, Number(acquired))
  }
  const task = { id: 'copy', email: 'buyer@example.test' }
  const db = { raw: async (_, bindings) => {
    assert.deepEqual(bindings, [task.email, task.id])
    return { rows: [] }
  } }
  assert.deepEqual(await chatMail(db, task), [])
})

test('chat migrations enforce unique reads and per-recipient delivery identities', async () => {
  const statements = []
  const { Migration20261212170000 } = require('../src/modules/admission/migrations/Migration20261212170000.ts')
  const { Migration20261212180000 } = require('../src/modules/admission/migrations/Migration20261212180000.ts')
  for (const migration of [Migration20261212170000, Migration20261212180000]) {
    await migration.prototype.up.call({ addSql: sql => statements.push(sql) })
  }
  assert.match(statements.join('\n'), /primary key\(actor_id, message_id\)/)
  assert.match(statements.join('\n'), /unique nulls not distinct \(message_id, owner_id, copy_request\)/)
})
