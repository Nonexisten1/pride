require('ts-node/register/transpile-only')
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {prepareLetters} = require('../src/lib/document-policy.ts')

test('document preflight builds MIME locally without creating a delivery transport', async t => {
  const transport = t.mock.method(require('nodemailer'), 'createTransport')
  const body = { from: 'a@example.test', to: 'b@example.test', subject: 'Test', text: 'one\ntwo' }
  const [raw] = await prepareLetters(body, [{ filename: 'test.pdf', content: Buffer.from('file') }], 10000)
  assert.equal(transport.mock.callCount(), 0)
  assert.ok(Buffer.isBuffer(raw))
  assert.doesNotMatch(raw.toString(), /(?<!\r)\n/)
})

test('each MIME part fits the limit after encoding and carries its original bytes exactly once', async () => {
  const body = { from:'a@example.test',to:'b@example.test',subject:'Документы',text:'Текст' }
  const files = [1,2,3].map(n => ({filename:`счёт-${n}.pdf`,content:Buffer.alloc(5000,n)}))
  const messages = await prepareLetters(body,files,11500)
  assert.equal(messages.length,3)
  for (const [index, raw] of messages.entries()) {
    assert.ok(raw.length <= 11500)
    assert.ok(raw.toString().replaceAll(/\s/g,'').includes(files[index].content.toString('base64')))
  }
  assert.equal((await prepareLetters(body,files,30000)).length,1)
  await assert.rejects(prepareLetters(body,files,5000), {code:'EMAILSIZE'})
})

test('only replacement increments version; void and replacement notify active previous recipients', () => {
  const { planChange, canDownload } = require('../src/lib/document-policy.ts')
  const doc = { version: 2, cancelled: false }
  const audience = { active: ['a','b','c'], previous: ['a','disabled'], selected: ['b','a'] }
  assert.deepEqual(planChange(doc,'edit',audience),{ ...doc, recipients: [] })
  const next = planChange(doc,'replace',audience)
  assert.deepEqual(next,{ version:3,cancelled:false,recipients:['a','b'] })
  assert.equal(canDownload(next,2,false),false)
  assert.equal(canDownload(next,2,true),true)
  assert.equal(canDownload(next,3,false),true)
  const cancelled = planChange(doc,'cancel',audience)
  assert.deepEqual(cancelled,{ version:2,cancelled:true,recipients:['a'] })
  assert.equal(canDownload(cancelled,2,false),false)
  assert.equal(canDownload(cancelled,2,true),true)
  assert.throws(() => planChange(cancelled,'replace',audience))
  assert.throws(() => planChange(doc,'resend',{ ...audience, selected:['disabled'] }))
  assert.deepEqual(planChange(doc,'resend',{...audience,selected:['c']}).recipients,['c'])
})

test('document commands require confirmed categories and cannot supply storage keys or tenant identity', () => {
  const { documentCommand } = require('../src/lib/document-api.ts')
  const command = { action:'create', selected:['buyer'], metadata:{category:'Акт'},source:{message_id:'pcm_msg',attachment_index:0} }
  assert.equal(documentCommand.safeParse(command).success,true)
  for (const extra of [{company_id:'foreign'},{metadata:{category:''}},{file:{key:'secret'}},{selected:[]},{source:undefined}]) {
    assert.equal(documentCommand.safeParse({...command,...extra}).success,false)
  }
})

test('failed writes remove new uploads but an unknown commit outcome preserves the file', async t => {
  const { persistUpload } = require('../src/lib/document-api.ts')
  const fs = require('node:fs/promises')
  const root = await fs.mkdtemp(require('node:path').join(require('node:os').tmpdir(),'documents-'))
  t.after(() => fs.rm(root,{recursive:true,force:true}))
  t.mock.method(fs,'statfs',async () => ({bsize:4096,blocks:10000000,bavail:9000000}))
  const upload = {filename:'test.pdf',content_base64:Buffer.from('%PDF-1.7\n%%EOF').toString('base64')}
  const db = {transaction:async callback => {await callback({}); throw new Error('commit unknown')}}
  await assert.rejects(persistUpload(db, root, upload, async () => { throw new Error('invalid recipient') }),/invalid recipient/)
  assert.deepEqual(await fs.readdir(root),[])
  await assert.rejects(persistUpload(db, root, upload, async () => 'saved'),/commit unknown/)
  assert.equal((await fs.readdir(root)).length,1)
})
