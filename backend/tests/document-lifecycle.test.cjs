require('ts-node/register/transpile-only')
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {createDocument,changeDocument,documentMail,listDocuments,documentFile} = require('../src/lib/documents.ts')

const actor = {company_id:'company', actor_id:'manager'}
const buyer = {owner_id:'buyer',email:'buyer@example.test'}
const input = {selected:['buyer','buyer'],metadata:{category:'Акт'},file:{filename:'file.pdf'}}

function fixture() {
  const data = {portal_chat_audience:[buyer], portal_document:[], portal_document_version:[],
    portal_document_change:[], portal_document_delivery:[], portal_invitation_outbox:[]}
  const db = name => {
    const rows = data[name]
    return {
      where(filter) {
        if(name==='portal_chat_audience') assert.equal(filter.company_id,actor.company_id)
        if(name==='portal_document') assert.equal(filter.company_id,actor.company_id)
        return this
      },
      select:()=>rows,
      insert:row=>rows.push({...row,version:row.version ?? 1}),
      forUpdate(){return this}, first:()=>rows[0], update:fields=>Object.assign(rows[0],fields),
      pluck:key=>rows.map(row=>row[key]),
    }
  }
  return {db,data}
}

test('manual registration and edits preserve the version; replacement and cancellation notify once each',async()=>{
  const {db,data} = fixture()
  const id = await createDocument(db,actor,{...input,manual:true})
  await changeDocument(db,actor,id,{action:'edit',metadata:{category:'Договор'}})
  assert.equal(data.portal_document[0].category,'Договор')
  assert.equal(data.portal_document_version.length,1)
  assert.equal(data.portal_invitation_outbox.length,0)
  await changeDocument(db,actor,id,{action:'replace',file:{filename:'second.pdf'}})
  await changeDocument(db,actor,id,{action:'cancel'})
  assert.deepEqual(data.portal_document_version.map(v=>v.version),[1,2])
  assert.deepEqual(data.portal_document_delivery.map(r=>r.method),['manual','automatic','cancel'])
  assert.deepEqual(data.portal_document_change.map(r=>r.action),['create','edit','replace','cancel'])
  assert.ok(data.portal_document_change.every(r=>r.actor_id===actor.actor_id))
  assert.equal(data.portal_invitation_outbox.length,2)
  for(const row of data.portal_invitation_outbox) {
    assert.equal(row.email,buyer.email)
    assert.equal(row.invitation_id,id)
    assert.equal(row.event,'document')
  }
  await assert.rejects(changeDocument(db,actor,id,{action:'resend',selected:['buyer']}),/cancelled/)
})

test('invalid recipients never create a document and repeated buyer ids queue one letter',async()=>{
  const {db,data} = fixture()
  for(const selected of [[],['buyer','foreign']]) {
    await assert.rejects(createDocument(db,actor,{...input,selected}),/Invalid recipients/)
  }
  assert.equal(data.portal_document.length,0)
  await assert.rejects(changeDocument(db,actor,'missing',{action:'cancel'}),/not found/)
  await createDocument(db,actor,input)
  assert.equal(data.portal_invitation_outbox.length,1)
})

test('buyer list stops at 50 and excludes manager data, previous versions cannot download',async()=>{
  const rows = Array.from({length:51},(_,id)=>({id}))
  const filters = []
  const db = name => ({
    where(value){filters.push(value);return this},orderBy(){return this},limit(){return this},offset(){return this},
    whereIn(_,ids){assert.equal(ids.length,50);return this},
    select(...fields){
      assert.ok(!fields.includes('actor_id'))
      if(name==='portal_document') return rows
      assert.equal(name,'portal_document_version')
      return [{document_id:1,version:2}]
    },
    join(){return this},first:()=>({version:2,file:input.file}),
  })
  db.raw = (_,args)=>{if(args) assert.deepEqual(args,['delivery',buyer.email]);return {rows:[]}}
  const result = await listDocuments(db,'company',false,{order_id:'order',category:'Акт',date:'2026-01-01'})
  assert.deepEqual(filters,[{company_id:'company'},{order_id:'order'},{category:'Акт'},{document_date:'2026-01-01'}])
  assert.equal(result.has_more,true)
  assert.equal(result.documents.length,50)
  assert.deepEqual(result.documents[1],{id:1,versions:[{document_id:1,version:2}]})
  assert.equal(result.recipients,undefined)
  assert.equal(await documentFile(db,'company',false,'doc',1),undefined)
  assert.equal(await documentFile(db,'company',false,'doc',2),input.file)
  assert.equal(await documentMail(db,{id:'delivery',email:buyer.email}),undefined)
})

test('schema prevents cross-company order references and pins deliveries to versions',async()=>{
  const {Migration20261212200000} = require('../src/modules/admission/migrations/Migration20261212200000.ts')
  const sql=[]
  await Migration20261212200000.prototype.up.call({addSql:s=>sql.push(s)})
  assert.match(sql.join('\n'),/foreign key\(order_id,company_id\) references portal_order_request\(id,company_id\)/)
  assert.match(sql.find(s=>s.includes('create table portal_document_delivery')),/foreign key\(document_id,version\) references portal_document_version/)
})
