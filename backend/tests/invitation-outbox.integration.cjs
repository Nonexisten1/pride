const assert = require('node:assert/strict')
const { test } = require('node:test')
const { randomUUID, randomBytes } = require('node:crypto')
require('ts-node/register/transpile-only')
const { Migration20261212120000 } = require('../src/modules/admission/migrations/Migration20261212120000.ts')
const { issueInvitation, deliverNextInvitation } = require('../src/lib/invitation-outbox.ts')
const { tokenHash } = require('../src/modules/admission/policy.cjs')

test('transactional invitations survive restart, revalidate access and avoid concurrent sends', async t => {
  const connection = process.env.TEST_DATABASE_URL
  assert.ok(connection, 'Set TEST_DATABASE_URL to an isolated PostgreSQL database')
  const schema = 'mail_' + randomUUID().replaceAll('-', '')
  const db = require('knex')({ client: 'pg', connection, searchPath: [schema] })
  await db.schema.createSchema(schema)
  t.after(async () => { await db.raw('drop schema ?? cascade', [schema]); await db.destroy() })
  const statements = []
  await Migration20261212120000.prototype.up.call({ addSql: sql => statements.push(sql) })
  for (const sql of statements) await db.raw(sql)
  await db.schema.alterTable("portal_invitation_attempt", table => table.text("reason"))
  await db.raw(`create table portal_staff_invitation (id text primary key, email text, token_hash text, expires_at timestamptz, deleted_at timestamptz);
    create table portal_company (id text primary key, status text, deleted_at timestamptz);
    create table portal_company_member (id text primary key, company_id text, email text, invitation_hash text, invitation_expires_at timestamptz, disabled_at timestamptz, deleted_at timestamptz, customer_id text);
    insert into portal_company values ('company','approved',null)`)
  const env = { EMAIL_DELIVERY_MODE: 'capture', INVITATION_MAIL_KEY: randomBytes(32).toString('hex') }
  const email = 'demo@example.test'
  const expires = new Date(Date.now() + 86400000 * 2)
  const sent = []
  const send = async mail => { sent.push(mail); return 'sent' }
  const enqueue = (role, rollback = false) => db.transaction(async trx => {
    const service = { withInvitationOutbox: async fn => fn({transactionManager:{execute:(sql,args)=>trx.raw(sql,args)}}) }
    const result = await issueInvitation(service, role, email, async hash => {
      const id = randomUUID()
      if (role === 'manager') await trx('portal_staff_invitation').insert({id,email,token_hash:hash,expires_at:expires})
      else await trx('portal_company_member').insert({id,email,company_id:'company',invitation_hash:hash,invitation_expires_at:expires})
      return {id}
    },env)
    if (rollback) throw Error('rollback')
    return result
  })
  await assert.rejects(enqueue('manager', true), /rollback/)
  assert.equal(await deliverNextInvitation(db,env,send), false)
  const staff = await enqueue('manager')
  assert.equal(await deliverNextInvitation(db,{...env, EMAIL_RECOVERY_PAUSED:'true'},send), false)
  await db('portal_mail_control').update({paused:true})
  assert.equal(await deliverNextInvitation(db,env,send),false)
  await db('portal_mail_control').update({paused:false})
  // A logical restore recreates the control table with a different OID.
  await db.raw('alter table portal_mail_control rename to old_control')
  await db.raw('create table portal_mail_control as table old_control')
  assert.equal(await deliverNextInvitation(db,env,send),false)
  await db.raw('drop table portal_mail_control')
  await db.raw('alter table old_control rename to portal_mail_control')
  const tasks = await db('portal_invitation_outbox').select()
  assert.ok(!JSON.stringify(tasks).includes(staff.token))
  await Promise.all([deliverNextInvitation(db,env,send),deliverNextInvitation(db,env,send)])
  assert.equal(sent.length, 1)
  assert.equal(sent[0].token,staff.token)
  const buyer = await enqueue('customer')
  await deliverNextInvitation(db,env,send)
  assert.equal(sent[1].token,buyer.token)
  const old = await enqueue('manager')
  await db('portal_staff_invitation').where({token_hash:tokenHash(old.token)}).update({token_hash:null})
  await deliverNextInvitation(db,env,send)
  await enqueue('customer')
  await db('portal_company').update({status:'disabled'})
  await deliverNextInvitation(db,env,send)
  assert.equal(sent.length,2)
  assert.equal((await db('portal_invitation_outbox').where({status:'cancelled'})).length,2)
  assert.deepEqual(await db('portal_invitation_attempt').where({status:'cancelled'}).pluck('reason'),
    ['invitation_inactive', 'invitation_inactive'])
  await enqueue('manager')
  await deliverNextInvitation(db,env,async()=>{ throw Object.assign(Error('temporary'),{responseCode:451}) })
  assert.equal(await deliverNextInvitation(db,env,send),false)
  await db('portal_invitation_outbox').where({status:'retrying'}).update({next_at:db.fn.now()})
  await deliverNextInvitation(db,env,async()=>{throw Error('lost response')})
  assert.equal((await db('portal_invitation_outbox').where({status:'unknown'})).length,1)
  assert.equal(await deliverNextInvitation(db,env,send),false)
  await enqueue('manager')
  const [interrupted] = await db('portal_invitation_outbox').where({status:'pending'}).update({status:'processing', attempts:1}).returning('id')
  await db('portal_invitation_attempt').insert({delivery_id:interrupted.id,attempt:1,status:'processing',started_at:new Date(0)})
  const { recoverInterruptedInvitations } = require('../src/lib/invitation-outbox.ts')
  await recoverInterruptedInvitations(db)
  assert.equal((await db('portal_invitation_outbox').where({id:interrupted.id}).first()).status,'unknown')
  assert.equal(await deliverNextInvitation(db,env,send),false)

  await t.test('a fresh worker never replays sent or blocked invitations after an allowlist change', async t => {
    const restricted = {
      ...env, EMAIL_DELIVERY_MODE: 'allowlist', EMAIL_ALLOWED_RECIPIENTS: 'other@example.test',
      SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', PASSWORD_RESET_ORIGIN: 'http://127.0.0.1:3000',
    }
    const blocked = await enqueue('manager')
    assert.equal(await deliverNextInvitation(db, restricted), true)
    const attempt = await db('portal_invitation_outbox as o')
      .join('portal_invitation_attempt as a', 'a.delivery_id', 'o.id')
      .where('o.invitation_id', blocked.id).select('o.status', 'a.reason')
    assert.deepEqual(attempt, [{ status: 'cancelled', reason: 'not_allowed' }])

    const worker = require('knex')({ client: 'pg', connection, searchPath: [schema] })
    t.after(() => worker.destroy())
    const allowed = { ...restricted, EMAIL_ALLOWED_RECIPIENTS: email }
    const before = sent.length
    assert.equal(await deliverNextInvitation(worker, allowed, send), false)
    const fresh = await enqueue('manager')
    assert.equal(await deliverNextInvitation(worker, allowed, send), true)
    assert.equal(await deliverNextInvitation(worker, allowed, send), false)
    assert.deepEqual(sent.slice(before).map(mail => mail.token), [fresh.token])
  })
})

test('legacy and disabled authors fall back to subscribed active buyers of the order company', async t => {
  const connection = process.env.TEST_DATABASE_URL
  assert.ok(connection)
  const schema = 'events_' + randomUUID().replaceAll('-', '')
  const db = require('knex')({ client: 'pg', connection, searchPath: [schema] })
  await db.schema.createSchema(schema)
  t.after(async () => { await db.raw('drop schema ?? cascade', [schema]); await db.destroy() })
  const { Migration20261212160000 } = require('../src/modules/admission/migrations/Migration20261212160000.ts')
  await db.raw(`create table portal_company(id text, status text, deleted_at timestamptz);
    create table portal_company_member(id text, company_id text, customer_id text, email text, disabled_at timestamptz, deleted_at timestamptz);
    create table portal_order_request(id text, company_id text, status text, proposal jsonb, documents_sent_at timestamptz, deleted_at timestamptz);
    create table portal_staff_member(id text, user_id text, role text, deleted_at timestamptz);
    create table "user"(id text, email text, deleted_at timestamptz);
    create table portal_application(id text, status text);
    create table provider_identity(id text, provider text, provider_metadata jsonb);
    insert into portal_company values ('company','approved',null);
    insert into portal_company_member values ('a','company','first','a@example.test',null,null),
      ('b','company','second','b@example.test',null,null), ('c','other','third','c@example.test',null,null);
    insert into portal_order_request(id,company_id,status) values ('order','company','submitted')`)
  const statements = []
  for (const migration of [Migration20261212120000, Migration20261212160000]) {
    await migration.prototype.up.call({ addSql: sql => statements.push(sql) })
  }
  for (const sql of statements) await db.raw(sql)
  await db.schema.alterTable("portal_invitation_attempt", table => table.text("reason"))
  const recipients = async () => (await db.raw("select owner_id from portal_recipients('order','paid') order by owner_id")).rows.map(r => r.owner_id)
  assert.deepEqual(await recipients(), ['a','b'])
  await db('portal_order_request').where({id:'order'}).update({author_id:'first'})
  assert.deepEqual(await recipients(), ['a'])
  await db('portal_company_member').where({id:'a'}).update({disabled_at:db.fn.now()})
  assert.deepEqual(await recipients(), ['b'])
  await db('portal_subscription').insert({owner_id:'b',all_orders:false,muted:['paid']})
  assert.deepEqual(await recipients(), [])
  await db('portal_order_request').where({id:'order'}).update({status:'paid'})
  assert.deepEqual(await db('portal_invitation_outbox').pluck('event'), ['disabled'])
})
