require('ts-node/register/transpile-only')
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {suggestCategory, prepareLetters} = require('../src/lib/document-policy.ts')

test('a filename suggests one specific category or leaves the choice to the manager', () => {
  for (const [file, category] of [
    ['Счёт-фактура №123.pdf','Счёт-фактура'], ['счет_001.xlsx','Счёт на оплату'],
    ['УПД-2026.pdf','УПД'], ['Договор и акт.pdf',null], ['photo.png',null], ['Контракт.pdf',null],
    ['Транспортная накладная.docx','Транспортная накладная'], ['акт сверки.pdf','Акт'],
  ]) assert.equal(suggestCategory(file),category,file)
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
