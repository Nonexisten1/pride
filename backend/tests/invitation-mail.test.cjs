const assert = require('node:assert/strict')
const { createServer } = require('node:net')
const { once } = require('node:events')
const { test } = require('node:test')
require('ts-node/register/transpile-only')
const { sendInvitationMail } = require('../src/lib/invitation-mail.ts')

const invitation = { role: 'customer', email: 'buyer@example.test', token: 'a'.repeat(64), expiresAt: new Date('2035-01-01') }

async function inbox(t, rejectAfter = Infinity) {
  const messages = []
  const server = createServer(socket => {
    let input = ''
    let data = false
    const message = { recipients: [], body: '' }
    socket.setEncoding('utf8')
    socket.write('220 test inbox\r\n')
    socket.on('data', chunk => {
      input += chunk
      while (input.includes('\r\n')) {
        const end = input.indexOf('\r\n')
        const line = input.slice(0, end)
        input = input.slice(end + 2)
        if (data && line !== '.') { message.body += line + '\n'; continue }
        if (line === '.') {
          data = false
          if (messages.length >= rejectAfter) { socket.write('450 temporary failure\r\n'); continue }
          messages.push(message)
        }
        if (line.startsWith('RCPT TO:')) message.recipients.push(line)
        if (line === 'DATA') data = true
        socket.write(data ? '354 go ahead\r\n' : '250 OK\r\n')
      }
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const env = { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(server.address().port), PASSWORD_RESET_ORIGIN: 'http://127.0.0.1:3000' }
  return { env, messages }
}

test('no delivery without an explicit mode, exact allowed address and valid invitation', async t => {
  const { env, messages } = await inbox(t)
  for (const settings of [{}, { EMAIL_DELIVERY_MODE: 'allowlist' }, { EMAIL_DELIVERY_MODE: 'allowlist', EMAIL_ALLOWED_RECIPIENTS: 'other@example.test' }, { EMAIL_DELIVERY_MODE: 'redirect', EMAIL_REDIRECT_TO: 'one@example.test,two@example.test' }]) {
    assert.equal(await sendInvitationMail(invitation, { ...env, ...settings }), 'blocked')
  }
  const capture = { ...env, EMAIL_DELIVERY_MODE: 'capture' }
  assert.equal(await sendInvitationMail({ ...invitation, expiresAt: new Date(0) }, capture), 'expired')
  assert.equal(await sendInvitationMail({ ...invitation, email: 'a@example.test,b@example.test' }, capture), 'blocked')
  assert.deepEqual(messages, [])
})

for (const [role, mode, path, recipient] of [
  ['customer', 'allowlist', 'activate', invitation.email],
  ['manager', 'redirect', 'staff/activate', 'demo@example.test'],
  ['manager', 'capture', 'staff/activate', invitation.email],
]) {
  test(`${mode}: SMTP receives a single ${role} invitation with both activation links`, async t => {
    const { env, messages } = await inbox(t)
    const status = await sendInvitationMail({ ...invitation, role }, { ...env, EMAIL_DELIVERY_MODE: mode,
      EMAIL_ALLOWED_RECIPIENTS: 'other@example.test, BUYER@example.test', EMAIL_REDIRECT_TO: 'demo@example.test' })
    assert.equal(status, 'sent')
    assert.equal(messages.length, 1)
    const { recipients, body } = messages[0]
    assert.deepEqual(recipients, [`RCPT TO:<${recipient}>`])
    if (mode === 'redirect') assert.ok(!body.includes(invitation.email))
    const parts = body.split(/Content-Type: text\/(?:plain|html);/i).slice(1)
    assert.equal(parts.length, 2)
    for (const part of parts) {
      const encoded = part.split('\n\n')[1].split('\n--')[0]
      const decoded = Buffer.from(encoded, 'base64').toString()
      assert.ok(decoded.includes(`http://127.0.0.1:3000/${path}#${invitation.token}`))
    }
  })
}

test('business and mandatory security notices use the same test address restrictions', async t => {
  const { sendEventMail } = require('../src/lib/invitation-mail.ts')
  const { env, messages } = await inbox(t)
  for (const event of ['paid', 'password', 'disabled', 'application_approved']) {
    const task = { email: invitation.email, event, invitation_id: 'por_test' }
    assert.equal(await sendEventMail(task, env), 'blocked')
    assert.equal(await sendEventMail(task, { ...env, EMAIL_DELIVERY_MODE: 'capture' }), 'sent')
  }
  assert.equal(messages.length, 4)
})

test('manual copy attaches the file while a digest only names it', async t => {
  const { sendChatMail } = require('../src/lib/invitation-mail.ts')
  const { env, messages } = await inbox(t)
  const file = Buffer.from('fake attachment').toString('base64')
  for (const event of ['copy', 'digest']) {
    const task = { email: invitation.email, event, entries: [{text:'Hello <script>', attachment_name:'chat.pdf', attachment_data:file}] }
    assert.equal(await sendChatMail(task, { ...env, EMAIL_DELIVERY_MODE: 'capture' }), 'sent')
  }
  assert.match(messages[0].body, /attachment; filename=chat.pdf/)
  assert.ok(messages[0].body.includes(file))
  assert.ok(!messages[1].body.includes(file))
})

test('private copies verify bytes before SMTP and missing files do not block digests', async t => {
  const fs = require('node:fs/promises')
  const { join } = require('node:path')
  const { sendChatMail } = require('../src/lib/invitation-mail.ts')
  const { env, messages } = await inbox(t)
  const root = await fs.mkdtemp(join(require('node:os').tmpdir(), 'mail-volume-'))
  t.after(() => fs.rm(root, {force:true,recursive:true}))
  const bytes = Buffer.from('file')
  const key = require('node:crypto').randomUUID()
  const file = { key, filename:'private.pdf', size:bytes.length, sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex') }
  await fs.writeFile(join(root,key),bytes)
  const task = {email:invitation.email,event:'copy',entries:[{text:'quote',private_files:{items:[file]}}]}
  const config = {...env,EMAIL_DELIVERY_MODE:'capture',PRIVATE_FILES_ROOT:root}
  await sendChatMail(task,config)
  assert.match(messages[0].body,/attachment; filename=private.pdf/)
  assert.ok(messages[0].body.includes(bytes.toString('base64')))
  await fs.unlink(join(root,key))
  await assert.rejects(sendChatMail(task,config), {code:'EPRIVATEFILE'})
  await sendChatMail({...task,event:'digest'},config)
  assert.equal(messages.length,2)
  assert.ok(!messages[1].body.includes(bytes.toString('base64')))
})

test('document mail delivers verified original bytes, cancellation omits them and oversize is rejected before SMTP', async t => {
  const fs = require('node:fs/promises')
  const { join } = require('node:path')
  const { sendDocumentMail } = require('../src/lib/invitation-mail.ts')
  const { env, messages } = await inbox(t)
  const root = await fs.mkdtemp(join(require('node:os').tmpdir(),'documents-'))
  t.after(() => fs.rm(root,{force:true,recursive:true}))
  const bytes = Buffer.from('document version 2')
  const key = require('node:crypto').randomUUID()
  const file = { key, filename:'act.pdf',size:bytes.length,sha256:require('node:crypto').createHash('sha256').update(bytes).digest('hex') }
  await fs.writeFile(join(root,key),bytes)
  const config = {...env,EMAIL_DELIVERY_MODE:'capture',PRIVATE_FILES_ROOT:root}
  const task = {email:invitation.email,document:{file,category:'Акт',version:2,cancelled:false}}
  await assert.rejects(sendDocumentMail(task,{...config,EMAIL_MESSAGE_BYTES:'100'}),{code:'EMAILSIZE'})
  assert.equal(messages.length,0)
  assert.equal(await sendDocumentMail(task,config),'sent')
  assert.ok(messages[0].body.includes(bytes.toString('base64')))
  await fs.unlink(join(root,key))
  await assert.rejects(sendDocumentMail(task,config),{code:'EPRIVATEFILE'})
  task.document.cancelled = true
  assert.equal(await sendDocumentMail(task,config),'sent')
  assert.equal(messages.length,2)
  assert.doesNotMatch(messages[1].body,/attachment;/)
})

test('chat copies split by encoded size, preflight the last file and never replay accepted parts', async t => {
  const { sendChatMail } = require('../src/lib/invitation-mail.ts')
  const entry = (name, size) => ({text: 'quote', attachment_name: name, attachment_data: Buffer.alloc(size, 65).toString('base64')})
  const send = (env, size) => sendChatMail({email: invitation.email, event: 'copy',
    entries: [entry('a.pdf', 3000), entry('b.pdf', size)]}, {...env, EMAIL_DELIVERY_MODE: 'capture', EMAIL_MESSAGE_BYTES: '7000'})
  const {env, messages} = await inbox(t)
  await assert.rejects(send(env, 6000), {code: 'EMAILSIZE'})
  assert.equal(messages.length, 0)
  assert.equal(await send(env, 3000), 'sent')
  assert.equal(messages.length, 2)
  assert.match(messages[0].body, /attachment; filename=a.pdf/)
  assert.match(messages[1].body, /attachment; filename=b.pdf/)
  const partial = await inbox(t, 1)
  await assert.rejects(send(partial.env, 3000), {code: 'EPARTIALMAIL'})
  assert.equal(partial.messages.length, 1)
  const rejected = await inbox(t, 0)
  await assert.rejects(send(rejected.env, 3000), {responseCode: 450})
})

test('blocked deliveries distinguish an absent SMTP configuration from a restricted address', async t => {
  const { env, messages } = await inbox(t)
  const { blockedReason } = require('../src/lib/invitation-mail.ts')
  const restricted = { ...env, EMAIL_DELIVERY_MODE: 'allowlist', EMAIL_ALLOWED_RECIPIENTS: 'other@example.test' }
  assert.equal(await sendInvitationMail(invitation, restricted), 'blocked')
  assert.equal(blockedReason(invitation.email, restricted), 'not_allowed')
  assert.equal(blockedReason(invitation.email, {}), 'smtp_config')
  assert.equal(blockedReason('invalid', restricted), 'invalid_email')
  assert.deepEqual(messages, [])
})
