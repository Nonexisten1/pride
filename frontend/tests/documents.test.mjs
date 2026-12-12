import assert from 'node:assert/strict'
import { test } from 'bun:test'
import { command, suggest } from '../src/lib/documents'

test('chat registration refers to an attachment and editing does not include recipients', () => {
  const data = new FormData()
  data.set('category','Акт')
  data.set('recipient','buyer')
  data.set('manual','on')
  const source = {message_id:'pcm_m',attachment_index:1}
  const created = command('create',data,{source,order:'por_a'})
  assert.deepEqual(created.source, source)
  assert.equal(created.manual,true)
  assert.equal(created.order_id,'por_a')
  assert.deepEqual(created.selected,['buyer'])
  const edit = command('edit',data,{id:'doc'})
  assert.deepEqual(edit,{action:'edit',id:'doc',metadata:{category:'Акт',comment:null,document_date:null,number:null}})
  assert.deepEqual(command('cancel',data,{id:'doc'}),{action:'cancel',id:'doc'})
})

test('ambiguous categories require a choice', () => {
  const names = ['Счёт на оплату','Счёт-фактура','Договор','Акт','Другое']
  assert.equal(suggest('Договор и акт.pdf', names),'')
  assert.equal(suggest('Счет-фактура №7.pdf', names),'Счёт-фактура')
})
test('a filename suggests one specific category or leaves the choice to the manager', () => {
  for (const [file, category] of [
    ['Счёт-фактура №123.pdf','Счёт-фактура'], ['счет_001.xlsx','Счёт на оплату'],
    ['УПД-2026.pdf','УПД'], ['Договор и акт.pdf',null], ['photo.png',null], ['Контракт.pdf',null],
    ['Транспортная накладная.docx','Транспортная накладная'], ['акт сверки.pdf','Акт'],
  ]) assert.equal(suggest(file,['Счёт на оплату','Счёт-фактура','УПД','Транспортная накладная','Акт','Договор','Другое']),category ?? "",file)
})


test('buyer sees version history but only the current version has a download link', async () => {
  const { mock } = await import('bun:test')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const doc = { id:'d',category:'Акт',version:2,versions:[{version:2,filename:'new.pdf'},{version:1,filename:'old.pdf'}] }
  mock.module('../src/lib/portal', () => ({ PortalError: class extends Error {}, session:async()=> 'buyer',portal:async()=>({categories:['Акт'],documents:[doc]}) }))
  const { Documents } = await import('../src/app/documents/list')
  const render = async () => renderToStaticMarkup(await Documents({query:{}}))
  const page = await render()
  assert.match(page,/old.pdf/)
  assert.match(page,/version=2/)
  assert.doesNotMatch(page,/version=1|Редактировать/)
  doc.cancelled=true
  assert.doesNotMatch(await render(),/\/documents\/download/)
})
