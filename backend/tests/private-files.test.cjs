require('ts-node/register/transpile-only')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtemp, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { diskStatus, savePrivateFile, loadPrivateFile } = require('../src/lib/private-files.ts')

const gib = 1024 ** 3
const disk = free => ({ bsize: 4096, blocks: 100*gib/4096, bavail: free*gib/4096 })
test('disk thresholds preserve ten percent and a minimum free reserve', () => {
  for (const [free, threshold] of [[64,0],[30,70],[20,80],[10,90]]) {
    assert.equal(diskStatus(disk(free), 0).threshold, threshold)
  }
  assert.equal(diskStatus(disk(11), gib).allowed, true)
  assert.equal(diskStatus(disk(11), gib + 1).allowed, false)
  assert.equal(diskStatus(disk(21), gib + 1, 20*gib).allowed, false)
  assert.equal(diskStatus({ ...disk(5), blocks: 10*gib/4096 }, 1).allowed, false)
})

test('a persisted attachment is verified on read and cannot escape its volume', async t => {
  const root = await mkdtemp(join(tmpdir(), 'pride-private-'))
  t.after(() => rm(root, { force:true, recursive:true }))
  const space = t.mock.method(require("node:fs/promises"), "statfs", async () => disk(10))
  await assert.rejects(savePrivateFile(root, Buffer.from("one")), /reserve/)
  space.mock.mockImplementation(async () => disk(64))
  const data = Buffer.from('one')
  const file = await savePrivateFile(root, data)
  assert.equal(file.size, data.length)
  assert.match(file.sha256, /^[0-9a-f]{64}$/)
  assert.deepEqual(await loadPrivateFile(root, JSON.parse(JSON.stringify(file))), data)
  await assert.rejects(loadPrivateFile(root, {...file, key:'../outside'}), /key/)
  await writeFile(join(root,file.key), 'two')
  await assert.rejects(loadPrivateFile(root,file), /integrity/)
})

test('backfill resumes after a lost update without deleting original data', async t => {
  const { migrateAttachment } = require('../src/lib/private-files.ts')
  const root = await mkdtemp(join(tmpdir(), 'pride-transfer-'))
  t.after(() => rm(root, {force:true, recursive:true}))
  t.mock.method(require('node:fs/promises'), 'statfs', async () => disk(64))
  const row = {id:'pcm_one',attachment_name:'test.pdf',attachment_size:3,attachment_data:'b25l'}
  await assert.rejects(migrateAttachment(root, row, async () => { throw Error('interrupted') }), /interrupted/)
  const store = async files => { row.private_files = files }
  await migrateAttachment(root, row, store)
  await migrateAttachment(root, row, store)
  assert.equal(row.attachment_data, 'b25l')
  assert.equal((await require('node:fs/promises').readdir(root)).length, 1)
  assert.equal((await loadPrivateFile(root,row.private_files.items[0])).toString(), 'one')
  await assert.rejects(migrateAttachment(root, {...row,private_files:null,attachment_size:4}, store), /size/)
})

test('a rejected batch leaves no earlier files on the volume', async t => {
  const fs = require('node:fs/promises')
  const { saveAttachmentBatch } = require('../src/lib/private-files.ts')
  const root = await mkdtemp(join(tmpdir(), 'pride-private-'))
  t.after(() => rm(root, { force:true, recursive:true }))
  let free = 11
  t.mock.method(fs, 'statfs', async () => disk(free--))
  const file = { filename:'test.pdf', bytes:Buffer.from('test') }
  await assert.rejects(saveAttachmentBatch(root, [file,file], () => {}), /reserve/)
  assert.deepEqual(await fs.readdir(root), [])
})

test('metrics report disk thresholds and an unavailable volume without breaking collection', async t => {
  const { Registry } = require('prom-client')
  const { observePrivateVolume } = require('../src/lib/private-files.ts')
  const registry = new Registry()
  const space = t.mock.method(require('node:fs/promises'), 'statfs', async () => disk(20))
  observePrivateVolume(registry, 'test-volume')
  assert.match(await registry.metrics(), /portal_private_files_threshold_percent 80/)
  space.mock.mockImplementation(async () => { throw new Error('offline') })
  assert.match(await registry.metrics(), /portal_private_files_threshold_percent -1/)
})

test('schema and locked backfill preserve legacy bytes across repeated runs', async t => {
  const { Migration20261212190000 } = require('../src/modules/admission/migrations/Migration20261212190000.ts')
  const migrate = require('../src/scripts/migrate-chat-files.ts').default
  const { Modules } = require('@medusajs/framework/utils')
  const statements = []
  await Migration20261212190000.prototype.up.call({ addSql: sql => statements.push(sql) })
  assert.deepEqual(statements, ['alter table portal_chat_message add column private_files jsonb'])
  const root = await mkdtemp(join(tmpdir(), 'backfill-'))
  const old = process.env.PRIVATE_FILES_ROOT
  process.env.PRIVATE_FILES_ROOT = root
  t.after(async () => {
    if (old === undefined) delete process.env.PRIVATE_FILES_ROOT
    else process.env.PRIVATE_FILES_ROOT = old
    await rm(root,{force:true,recursive:true})
  })
  t.mock.method(require('node:fs/promises'),'statfs',async () => disk(64))
  const row = {id:'pcm_test',attachment_name:'test.pdf',attachment_size:3,attachment_data:'b25l'}
  const db = require('knex')({client:'pg'})
  t.after(() => db.destroy())
  let writes = 0
  db.client.runner = query => ({run:async () => {
    const sql = query.toSQL()
    assert.match(sql.sql,/private_files" is null/)
    if (sql.method === 'first') return row.private_files ? undefined : row
    assert.equal(sql.method,'update')
    Object.assign(row,query._single.update)
    writes++
    return 1
  }})
  const lock = {execute: (key,run) => { assert.equal(key,'portal:private-files'); return run() }}
  const container = { resolve: id => id === Modules.LOCKING ? lock : db }
  await migrate({container})
  await migrate({container})
  assert.equal(writes,1)
  assert.equal(row.attachment_data,'b25l')
  assert.equal((await loadPrivateFile(root,row.private_files.items[0])).toString(),'one')
})
