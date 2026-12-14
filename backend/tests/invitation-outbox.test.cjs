const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
require('ts-node/register/transpile-only')
const { issueInvitation, deliverNextInvitation } = require('../src/lib/invitation-outbox.ts')
const { tokenHash } = require('../src/modules/admission/policy.cjs')
const env = { EMAIL_DELIVERY_MODE: 'capture', INVITATION_MAIL_KEY: randomBytes(32).toString('hex') }

test('manual issuance needs no SMTP key and only saves the hash', async () => {
  let saved
  const issued = await issueInvitation(null, 'customer', 'buyer@example.test', async hash => {
    saved = hash
    return { id: 'member' }
  }, {})
  assert.equal(tokenHash(issued.token), saved)
})

// Exercise the real Knex query builder, substituting only the database responses.
async function delivery(t, role, attempts, error) {
  const db = require('knex')({ client: 'pg' })
  t.after(() => db.destroy())
  const started = new Date()
  const row = { attempts, started_at: started }
  const service = { withInvitationOutbox: fn => fn({ transactionManager: {
    execute: (_, args) => { [row.id, row.role, row.email, row.invitation_id] = args },
  } }) }
  const issued = await issueInvitation(service, role, 'test@example.test', async () => ({ id: 'invite' }), env)
  const expires = new Date(Date.now() + 86400000)
  const responses = [{ paused: false }, row, { expires_at: expires, invitation_expires_at: expires }]
  const updates = []
  const store = { transaction: run => run(db) }
  db.client.runner = query => ({ run: async () => {
    const sql = query.toSQL()
    if (sql.method === 'first') return responses.shift()
    if (sql.method === 'update') updates.push(query._single.update)
    return 1
  } })
  let token
  await deliverNextInvitation(store, env, async mail => {
    token = mail.token
    if (error) throw error
    return 'sent'
  })
  assert.equal(token, issued.token)
  const [delivery, attempt] = updates.slice(-2)
  assert.equal(delivery.status, attempt.status)
  return { status: delivery.status, minutes: delivery.next_at && (delivery.next_at - started) / 60000 }
}

for (const [error, status] of [
  [{ code: 'ECONNECTION', command: 'CONN' }, 'unknown'],
  [{ code: 'ETIMEDOUT' }, 'unknown'],
  [{ code: 'EPARTIALMAIL', cause: {responseCode: 450} }, 'unknown'],
  [{ code: 'EDNS' }, 'retrying'],
  [{ code: "EPRIVATEFILE" }, "retrying"],
  [{ responseCode: 550 }, 'failed'],
  [null, 'sent'],
]) {
  test(`SMTP ${error?.code ?? error?.responseCode ?? 'acceptance'} results in ${status}`, async t => {
    assert.equal((await delivery(t, 'customer', 0, error)).status, status)
  })
}

test('temporary SMTP rejections follow ADR 0013 from first attempt and stop after 24 hours', async t => {
  const schedule = [1, 5, 15, 60, 180, 360, 720, 1440]
  for (const [attempt, minutes] of schedule.entries()) {
    assert.deepEqual(await delivery(t, 'manager', attempt, { responseCode: 451 }), { status: 'retrying', minutes })
  }
  assert.equal((await delivery(t, 'manager', schedule.length, { responseCode: 451 })).status, 'failed')
})

test('new installations enable delivery but a dump without approval stays blocked', async () => {
  const { Migration20261212120000 } = require('../src/modules/admission/migrations/Migration20261212120000.ts')
  const statements = []
  await Migration20261212120000.prototype.up.call({ addSql: sql => statements.push(sql) })
  const sql = statements.join('\n')
  assert.match(sql, /insert into portal_mail_control .*values \(false, 'portal_mail_control'::regclass\)/)
  assert.match(sql, /primary key\(delivery_id, attempt\)/)
})

test('worker skips recovery while paused and stops polling an empty queue', async t => {
  const { default: worker } = require('../src/jobs/invitation-mail.ts')
  const original = process.env
  t.after(() => { process.env = original })
  process.env = { ...original, ...env, EMAIL_RECOVERY_PAUSED: 'true' }
  await worker({ resolve: () => assert.fail('Paused worker accessed database') })
  process.env.EMAIL_RECOVERY_PAUSED = 'false'
  const calls = []
  const db = table => {
    assert.equal(table, 'portal_mail_control')
    return { where: ({ paused }) => {
      assert.equal(paused, false)
      return { whereRaw: () => ({ first: async () => undefined }) }
    } }
  }
  db.raw = async () => calls.push('recover')
  db.transaction = async () => { calls.push('claim') }
  await worker({ resolve: () => db })
  assert.deepEqual(calls, ['recover', 'claim'])
})

test('SMTP diagnostics expose only safe categories without addresses or links', () => {
  const {failureReason} = require('../src/lib/invitation-outbox.ts')
  const response = 'buyer@example.test https://example.test/?token=secret'
  for (const [error,expected] of [[{responseCode:550},'smtp_rejected'],[{responseCode:451},'smtp_temporary'],
    [{code:'EDNS'},'dns'],[{code:'EMAILSIZE'},'size'],[{code:'EPRIVATEFILE'},'attachment'],[{code:'EPARTIALMAIL'},'partial'],[{},'uncertain']]) {
    assert.equal(failureReason({...error,response}),expected)
  }
})

for (const [event, reason] of [
  ['document', 'document_inactive'], ['digest', 'chat_inactive'], ['copy', 'chat_inactive'],
  ['paid', 'recipient_inactive'], [null, 'invitation_inactive'],
]) {
  test(`ineligible ${event ?? 'invitation'} records a cancellation before SMTP`, async t => {
    const db = require('knex')({ client: 'pg' })
    t.after(() => db.destroy())
    const row = { id: 'delivery', attempts: 1, role: 'manager', email: 'test@example.test',
      event, invitation_id: 'source', owner_id: 'owner' }
    const responses = [{ paused: false }, row, undefined]
    const attempts = []
    db.client.runner = query => ({ run: async () => {
      const sql = query.toSQL()
      if (sql.method === 'first') return responses.shift()
      if (sql.method === 'insert') attempts.push(query._single.insert)
      return { rows: [], rowCount: 0 }
    } })
    const store = { transaction: run => run(db) }
    await deliverNextInvitation(store, env, async () => assert.fail('Unexpected send'))
    assert.deepEqual(attempts, [{ delivery_id: row.id, attempt: 2, status: 'cancelled', reason }])
  })
}
