import assert from 'node:assert/strict'
import { mock, test } from 'bun:test'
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


const response=mock()
const session=mock(async role=>role)
class PortalError extends Error { status=404 }

test('buyer sees version history but only the current version has a download link', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server')
  const doc = { id:'d',category:'Акт',version:2,versions:[{version:2,filename:'new.pdf'},{version:1,filename:'old.pdf'}] }
  mock.module('../src/lib/portal', () => ({ PortalError, session, portalResponse:response, portal:async()=>({categories:['Акт'],documents:[doc]}) }))
  const { Documents } = await import('../src/app/documents/list')
  const render = async () => renderToStaticMarkup(await Documents({query:{}}))
  const page = await render()
  assert.match(page,/old.pdf/)
  assert.match(page,/version=2/)
  assert.doesNotMatch(page,/version=1|Редактировать/)
  doc.cancelled=true
  assert.doesNotMatch(await render(),/\/documents\/download/)
})

test('document pages bind the staff route company and never accept it from buyer search params',async()=>{
  const {default:Buyer}=await import('../src/app/documents/page')
  const {default:Manager}=await import('../src/app/staff/[id]/documents/page')
  const searchParams=Promise.resolve({company_id:'pco_other'})
  assert.equal((await Buyer({searchParams})).props.company,undefined)
  assert.equal((await Manager({searchParams,params:Promise.resolve({id:'pco_staff'})})).props.company,'pco_staff')
})

test('download proxy only serves approved attachment responses without caching',async()=>{
  session.mockClear()
  const {GET}=await import('../src/app/documents/download/route')
  const send=params=>GET(new Request(`https://example.test/?id=${crypto.randomUUID()}&${params}`))
  assert.equal((await send('version=0')).status,400)
  response.mockResolvedValue(new Response('pdf',{headers:{'content-type':'application/pdf','content-disposition':'attachment; filename=a.pdf'}}))
  const file=await send('version=2')
  assert.equal(await file.text(),'pdf')
  assert.equal(file.headers.get('cache-control'),'private, no-store')
  assert.equal(session.mock.calls[0][0],'customer')
  response.mockResolvedValue(new Response('html',{headers:{'content-type':'text/html'}}))
  assert.equal((await send('company_id=pco_a&version=1')).status,502)
  assert.equal(session.mock.calls[1][0],'user')
  response.mockRejectedValue(new PortalError())
  assert.equal((await send('version=1')).status,404)
})
