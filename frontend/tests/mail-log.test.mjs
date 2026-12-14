import {mock,test} from 'bun:test'
import assert from 'node:assert/strict'
import {renderToStaticMarkup} from 'react-dom/server'
const portal = mock()
class PortalError extends Error { constructor(status){super();this.status=status} }
mock.module('../src/lib/portal',()=>({portal,session:async()=>'staff',PortalError}))
mock.module('next/navigation',()=>({notFound(){throw new Error('hidden')},redirect(url){throw new Error(url)}}))
const {default:Log} = await import('../src/app/staff/mail-log/page')

test('mail log separates SMTP acceptance from delivery, filters and hides forbidden retries',async()=>{
  const entry = {id:'id',event:'paid',status:'sent',created_at:'2026-01-03T10:00:00Z',email:'buyer@example.test',attempts:[]}
  portal.mockResolvedValue({entries:[entry]})
  const html = renderToStaticMarkup(await Log({searchParams:Promise.resolve({status:'sent',token:'secret'})}))
  assert.equal(portal.mock.calls[0][0],'/admin/portal/mail-log?status=sent')
  assert.match(html,/Принято SMTP/)
  assert.match(html,/buyer@example.test/)
  assert.doesNotMatch(html,/Повторить отправку/)
  portal.mockResolvedValue({entries:[{...entry,status:'failed',can_retry:true,attempts:[{attempt:1,status:'failed',started_at:entry.created_at,reason:'smtp_rejected'}]}]})
  const failed = renderToStaticMarkup(await Log({searchParams:Promise.resolve({})}))
  assert.match(failed,/Повторить отправку/)
  assert.match(failed,/Отказ SMTP/)
  portal.mockRejectedValue(new PortalError(403))
  await assert.rejects(Log({searchParams:Promise.resolve({})}),/hidden/)
})
