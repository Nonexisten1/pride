require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { Migration20261212180000 } = require('../src/modules/admission/migrations/Migration20261212180000.ts')
const { queueDigests, copyMessage, chatMail } = require('../src/lib/chat-mail.ts')

test('digest groups unread messages and honors cooldown, full reading and manual delivery', async t => {
  const connection = process.env.TEST_DATABASE_URL
  assert.ok(connection)
  const schema = 'digest_' + randomUUID().replaceAll('-', '')
  const db = require('knex')({ client: 'pg', connection, searchPath: [schema] })
  await db.schema.createSchema(schema)
  t.after(async () => { await db.raw('drop schema ?? cascade', [schema]); await db.destroy() })
  await db.raw(`create table portal_chat_message(id text primary key, request_id text, company_id text default 'c', order_id text, actor_id text default 'staff', sender_type text default 'manager',
    text text, created_at timestamptz default now(), attachment_name text, attachment_data text, private_files jsonb, deleted_at timestamptz);
    create table portal_obsolete_attachment(message_id text, attachment_index integer);
    create table portal_chat_read(actor_id text, message_id text);
    create table portal_order_request(id text, company_id text, author_id text);
    create table portal_company(id text, status text, deleted_at timestamptz);
    create table portal_subscription(owner_id text, all_orders boolean, muted text[]);
    create table portal_company_member(id text, company_id text, customer_id text, email text, disabled_at timestamptz, deleted_at timestamptz);
    create table portal_staff_member(id text, user_id text, role text, deleted_at timestamptz);
    create table "user"(id text, email text, deleted_at timestamptz);
    insert into portal_company values ('c','approved',null);
    insert into portal_company_member values ('m','c','buyer','first@example.test',null,null),('other','d','foreign','second@example.test',null,null);
    insert into portal_staff_member values ('s','staff','manager',null);
    insert into "user" values ('staff','manager@example.test',null);
    create table portal_invitation_outbox(id uuid primary key default gen_random_uuid(), event text, invitation_id text, owner_id text, role text, email text, status text default 'pending', created_at timestamptz default now())`)
  const statements = []
  await Migration20261212180000.prototype.up.call({ addSql: sql => statements.push(sql) })
  for (const sql of statements) await db.raw(sql)
  const send = id => db('portal_chat_message').insert({ id, text: id })
  const read = message_id => db('portal_chat_read').insert({ message_id, actor_id: 'buyer' })
  const digests = () => db('portal_invitation_outbox').where({ event:'digest' })
  const age = () => db.raw("update portal_chat_message set created_at=now()-interval '121 seconds'")
  await db('portal_chat_message').insert({id:'instant', request_id:randomUUID(), copy_to:JSON.stringify(['m'])})
  assert.equal((await db('portal_chat_delivery').where({message_id:'instant'})).length,1)
  await send('one'); await send('two'); await send('copied')
  await queueDigests(db)
  assert.equal((await digests()).length, 0)
  const viewer = { company_id:'c', actor_id:'staff', sender_type:'manager' }
  await assert.rejects(copyMessage(db, viewer, 'copied', ['other'], randomUUID()))
  const request = randomUUID()
  await copyMessage(db, viewer, 'copied', ['m'], request)
  await copyMessage(db, viewer, 'copied', ['m'], request)
  assert.equal((await db('portal_invitation_outbox').where({event:'copy'})).length, 2)
  await age(); await Promise.all([queueDigests(db),queueDigests(db)])
  const tasks = await digests()
  assert.equal(tasks.length, 1)
  await read('two')
  assert.deepEqual((await chatMail(db,tasks[0])).map(row => row.text), ['one'])
  await digests().update({status:'sent'})
  await send('three'); await age(); await queueDigests(db)
  assert.equal((await digests()).length,1)
  await read('one'); await read('three'); await read('copied')
  assert.deepEqual(await chatMail(db,tasks[0]), [])
  await send('four'); await age(); await queueDigests(db)
  assert.equal((await digests()).length,2)
  const copy = await db('portal_invitation_outbox').where({event:'copy',invitation_id:'copied'}).first()
  assert.equal((await chatMail(db,copy)).length,1)
  await db('portal_obsolete_attachment').insert({message_id:'copied',attachment_index:1})
  assert.deepEqual(await chatMail(db,copy),[])
  await assert.rejects(copyMessage(db,viewer,'copied',['m'],randomUUID()))
})
