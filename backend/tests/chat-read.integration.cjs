require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { Migration20261212170000 } = require('../src/modules/admission/migrations/Migration20261212170000.ts')
const { markRead, chatState } = require('../src/lib/chat-read.ts')

test('read receipts are private, idempotent and shared across company and order views', async t => {
  const connection = process.env.TEST_DATABASE_URL
  assert.ok(connection)
  const schema = 'receipts_' + randomUUID().replaceAll('-', '')
  const db = require('knex')({ client: 'pg', connection, searchPath: [schema] })
  await db.schema.createSchema(schema)
  t.after(async () => { await db.raw('drop schema ?? cascade', [schema]); await db.destroy() })
  await db.raw(`create table portal_chat_message(id text, company_id text, order_id text, actor_id text, sender_type text,
    text text, created_at timestamptz default now(), attachment_name text, attachment_size integer, deleted_at timestamptz);
    create table portal_order_request(id text, company_id text, author_id text, created_at timestamptz default now(),
      proposal jsonb, confirmed_by text, confirmed_at timestamptz, paid_by text, paid_at timestamptz,
      shipped_by text, shipped_at timestamptz, documents_sent_by text, documents_sent_at timestamptz, deleted_at timestamptz);
    insert into portal_order_request(id,company_id,author_id) values ('o','c','first');
    insert into portal_chat_message(id,company_id,order_id,actor_id,sender_type) values
      ('reply','c','o','manager','manager'),('mine','c',null,'first','customer'),('foreign','other',null,'manager','manager')`)
  const statements = []
  await Migration20261212170000.prototype.up.call({ addSql: sql => statements.push(sql) })
  for (const sql of statements) await db.raw(sql)
  const first = { company_id: 'c', actor_id: 'first' }
  const second = { ...first, actor_id: 'second' }
  assert.equal((await chatState(db, first)).unread, 1)
  assert.equal((await chatState(db, second)).unread, 3)
  await Promise.all([1, 2].map(() => markRead(db, first, ['reply', 'mine', 'foreign'])))
  assert.equal((await chatState(db, first)).unread, 0)
  assert.equal((await chatState(db, second)).unread, 3)
  assert.deepEqual(await db('portal_chat_read').pluck('message_id'), ['reply'])
  await db.raw(`create table portal_chat_delivery(message_id text, delivery_id text, copy_request text);
    create table portal_invitation_outbox(id text, status text);
    insert into portal_chat_delivery values ('reply','mail','request');
    insert into portal_invitation_outbox values ('mail','pending')`)
  const manager = {company_id: "c", actor_id: "manager", sender_type: "manager"}
  const before = await chatState(db, manager)
  await db("portal_invitation_outbox").update({status: "sent"})
  assert.notDeepEqual(await chatState(db, manager), before)
  assert.equal((await chatState(db, first)).copies, undefined)
})
