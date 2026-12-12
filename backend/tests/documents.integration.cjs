require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')

test('document references stay inside a company and old chat attachments are no longer public to buyers', async t => {
  const connection = process.env.TEST_DATABASE_URL
  assert.ok(connection)
  const schema = 'documents_' + randomUUID().replaceAll('-', '')
  const db = require('knex')({ client:'pg', connection, searchPath:[schema] })
  await db.schema.createSchema(schema)
  t.after(async () => { await db.raw('drop schema ?? cascade',[schema]); await db.destroy() })
  await db.raw(`create table portal_company(id text primary key);
    create table portal_order_request(id text primary key, company_id text not null);
    create table portal_invitation_outbox(id uuid primary key);
    insert into portal_company values ('a'),('b'); insert into portal_order_request values ('order','a')`)
  const { Migration20261212200000 } = require('../src/modules/admission/migrations/Migration20261212200000.ts')
  const sql = []
  await Migration20261212200000.prototype.up.call({addSql:s => sql.push(s)})
  for (const statement of sql) await db.raw(statement)
  const id = randomUUID()
  const doc = {id,company_id:'a',order_id:'order',category:'Акт',created_by:'staff'}
  await assert.rejects(db('portal_document').insert({...doc,company_id:'b'}),{code:'23503'})
  await db('portal_document').insert(doc)
  const version = {document_id:id, version:1, file:{key:randomUUID()}, actor_id:'staff',message_id:'msg',attachment_index:0}
  await db('portal_document_version').insert(version)
  const blocked = async () => !!await db('portal_obsolete_attachment').where({message_id:'msg',attachment_index:0}).first()
  assert.equal(await blocked(),false)
  await db('portal_document').where({id}).update({cancelled:true})
  assert.equal(await blocked(),true)
  await db('portal_document').where({id}).update({cancelled:false,version:2})
  assert.equal(await blocked(),true)
  await assert.rejects(db('portal_document_version').insert({...version,version:2}),{code:'23505'})
})
