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
