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

test('chat credit is per recipient and version; manual and edit actions do not enqueue', async t => {
  const connection = process.env.TEST_DATABASE_URL
  assert.ok(connection)
  const schema = 'delivery_' + randomUUID().replaceAll('-', '')
  const db = require('knex')({client:'pg',connection,searchPath:[schema]})
  await db.schema.createSchema(schema)
  t.after(async () => { await db.raw('drop schema ?? cascade',[schema]); await db.destroy() })
  await db.raw(`create table portal_company(id text primary key);
    create table portal_order_request(id text primary key, company_id text not null);
    create table portal_invitation_outbox(id uuid primary key, event text, invitation_id text, owner_id text, role text, email text, status text default 'pending');
    create view portal_mail_log as select * from portal_invitation_outbox;
    create table portal_chat_delivery(message_id text, owner_id text, delivery_id uuid, copy_request uuid);
    create table portal_chat_audience(company_id text, owner_id text, email text);
    insert into portal_chat_audience values ('a','first','one@example.test'),('a','second','two@example.test'),('b','foreign','three@example.test');
    insert into portal_company values ('a'),('b');
    insert into portal_invitation_outbox values (gen_random_uuid(),'copy','msg','first','customer','one@example.test','sent');
    insert into portal_chat_delivery select 'msg','first',id,gen_random_uuid() from portal_invitation_outbox`)
  const { Migration20261212200000 } = require('../src/modules/admission/migrations/Migration20261212200000.ts')
  const sql = []
  await Migration20261212200000.prototype.up.call({addSql:s => sql.push(s)})
  for (const statement of sql) await db.raw(statement)
  const { createDocument, changeDocument, documentMail, listDocuments, documentFile } = require('../src/lib/documents.ts')
  const actor = {company_id:'a',actor_id:'staff'}
  const input = {metadata:{category:'Акт'},selected:['first','second'], file:{key:randomUUID()},source:{message_id:'msg',attachment_index:1}}
  const create = data => db.transaction(trx => createDocument(trx,actor,data))
  await assert.rejects(create({...input,selected:['foreign']}))
  const id = await create(input)
  const change = data => db.transaction(trx => changeDocument(trx,actor,id,data))
  const jobs = () => db('portal_invitation_outbox').where({event:'document'})
  assert.deepEqual((await jobs()).map(j=>j.owner_id),['second'])
  assert.deepEqual(await db('portal_document_delivery').orderBy('owner_id').pluck('method'),['chat','automatic'])
  await create({...input,source:undefined,manual:true})
  await change({action:'edit', metadata:{category:'Акт',comment:'corrected'}})
  assert.equal((await jobs()).length,1)
  const original = await jobs().first()
  assert.equal((await documentMail(db,original)).version,1)
  await change({action:'replace',file:{key:randomUUID()}})
  assert.equal(await documentMail(db,original),undefined)
  assert.equal((await jobs()).length,3)
  const buyer = await listDocuments(db,'a',false,{category:'Акт'})
  assert.equal(buyer.documents.length,2)
  assert.equal(JSON.stringify(buyer).includes(input.file.key),false)
  assert.equal(JSON.stringify(buyer).includes('example.test'),false)
  assert.equal((await listDocuments(db,'b',false,{})).documents.length,0)
  assert.equal(await documentFile(db,'a',false,id,1),undefined)
  assert.equal(await documentFile(db,'b',true,id,1),undefined)
  assert.deepEqual(await documentFile(db,'a',true,id,1),input.file)
  assert.ok(await documentFile(db,'a',false,id,2))
  await db('portal_chat_audience').where({owner_id:'first'}).delete()
  await change({action:'cancel'})
  assert.equal((await jobs()).length,4)
  assert.equal(await documentFile(db,'a',false,id,2),undefined)
  assert.equal((await db('portal_document').where({id}).first()).version,2)
  assert.equal((await db('portal_document_change').where({document_id:id})).length,4)
  await assert.rejects(change({action:'resend',selected:['second']}))
})
