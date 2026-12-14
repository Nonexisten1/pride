require('ts-node/register/transpile-only')
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {cleanMailLog,mailLog,retryMail}=require('../src/lib/mail-log.ts')
const {default:expire}=require('../src/jobs/mail-retention.ts')

function fixture(t) {
  const db=require('knex')({client:'pg'})
  t.after(()=>db.destroy())
  const calls=[]
  const store = table => db(table)
  store.transaction=run=>run(db)
  store.raw=(...args)=>db.raw(...args)
  db.client.runner=query=>({run:async()=>{
    const sql=query.toSQL()
    calls.push(sql)
    if(sql.method==='first') return {paused:false}
    if(sql.method==='select') return [{event:'paid',status:'failed'},{event:'invitation',status:'failed'}]
    return 1
  }})
  return {db:store,calls}
}

test('mail archive tracks state without copying invitation references or payloads',async()=>{
  const {Migration20261212210000}=require('../src/modules/admission/migrations/Migration20261212210000.ts')
  const statements=[]
  await Migration20261212210000.prototype.up.call({addSql:s=>statements.push(s)})
  const sql=statements.join('\n')
  assert.match(sql,/after insert or update of status/)
  assert.doesNotMatch(sql,/invitation_id|token|password|content_base64/)
  assert.match(sql,/references portal_mail_log\(id\)/)
})

test('cleanup respects configured cutoffs and protects unresolved mail and document history',async t=>{
  const {db,calls}=fixture(t)
  const now=new Date('2026-03-01T10:00:00Z')
  await assert.rejects(cleanMailLog(db,now,{MAIL_OUTBOX_DAYS:'0'}),/Invalid/)
  assert.equal(calls.length,0)
  await cleanMailLog(db,now,{MAIL_OUTBOX_DAYS:'4'})
  assert.equal(calls.length,3)
  for(const [index,days] of [4,30,90].entries()) {
    assert.equal(calls[index].bindings.find(b=>b instanceof Date).getTime(),now.getTime()-days*86400000)
    assert.ok(!calls[index].bindings.includes('unknown'))
    assert.ok(!calls[index].bindings.includes('failed'))
  }
  assert.match(calls[2].sql,/not exists .*portal_document_delivery/)
  await expire({resolve:()=>db})
  assert.match(calls[3].sql,/approved_table = tableoid/)
})

test('filters bind email and repeat policy applies to both list and guarded update',async t=>{
  const {db,calls}=fixture(t)
  const rows=await mailLog(db,{email:' buyer@example.test ',status:'failed',event:'paid'})
  assert.deepEqual(rows.map(row=>row.can_retry),[true,false])
  assert.ok(calls[0].bindings.includes('buyer@example.test'))
  assert.equal(await retryMail(db,'task'),true)
  assert.match(calls[1].sql,/for share/)
  assert.ok(calls[2].bindings.includes('failed'))
  assert.ok(!calls[2].bindings.includes('invitation'))
})

test('recovery pause prevents both retention and retry before database access', async t => {
  const previous = process.env.EMAIL_RECOVERY_PAUSED
  t.after(() => {
    if (previous === undefined) delete process.env.EMAIL_RECOVERY_PAUSED
    else process.env.EMAIL_RECOVERY_PAUSED = previous
  })
  process.env.EMAIL_RECOVERY_PAUSED = 'true'
  await expire({ resolve: () => assert.fail('database accessed during recovery') })
  assert.equal(await retryMail({ transaction: () => assert.fail('retry during recovery') }, 'task'), false)
})
