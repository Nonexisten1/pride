import { Gauge, type Registry } from "prom-client"
import { createHash, randomUUID } from "node:crypto"
import { link, mkdir, open, readFile, statfs, unlink } from "node:fs/promises"
import { join } from "node:path"

export type PrivateFile = { key: string; sha256: string; size: number }
type Space = { bsize: number; blocks: number; bavail: number }

export function diskStatus({ bsize, blocks, bavail }: Space, bytes: number, minimum = 5 * 1024 ** 3) {
  const free = bavail * bsize
  const total = blocks * bsize
  const used = 100 * (blocks - bavail) / blocks
  const threshold = [90, 80, 70].find(level => used >= level) ?? 0
  const reserve = Math.max(Math.ceil(total / 10), minimum)
  const allowed = total > 0 && free - Math.ceil(bytes / bsize) * bsize >= reserve
  return { free, total, threshold, allowed }
}

function checksum(data: Buffer) {
  return createHash("sha256").update(data).digest("hex")
}

export async function savePrivateFile(root: string, data: Buffer): Promise<PrivateFile> {
  const minimum = process.env.PRIVATE_FILES_RESERVE_BYTES
  if (!diskStatus(await statfs(root), data.length, minimum ? Number(minimum) : undefined).allowed) {
    throw new Error("Private storage reserve reached")
  }
  const key = randomUUID()
  const path = join(root, key)
  const handle = await open(path, "wx", 0o600)
  try {
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
  } catch (error) {
    await unlink(path).catch(() => undefined)
    throw error
  }
  return { key, sha256: checksum(data), size: data.length }
}

export async function loadPrivateFile(root: string, file: PrivateFile) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(file.key)) {
    throw new Error("Invalid private file key")
  }
  const data = await readFile(join(root, file.key))
  if (data.length !== file.size || checksum(data) !== file.sha256) throw new Error("File integrity check failed")
  return data
}

export type StoredAttachment = PrivateFile & { filename: string }
export type AttachmentSet = { items: StoredAttachment[] }
export async function privateRoot() {
  const root = process.env.PRIVATE_FILES_ROOT || join(process.cwd(), ".private-files")
  await mkdir(root, { recursive: true, mode: 0o700 })
  return root
}

type LegacyAttachment = {
  id: string; attachment_name: string; attachment_size: number; attachment_data: string; private_files?: AttachmentSet | null
}

export async function migrateAttachment(root: string, row: LegacyAttachment, store: (files: AttachmentSet) => Promise<void>) {
  if (row.private_files) return
  const bytes = Buffer.from(row.attachment_data, "base64")
  if (bytes.length !== row.attachment_size) throw new Error("Legacy attachment size mismatch")
  const sha256 = checksum(bytes)
  const hash = checksum(Buffer.from(`${row.id}:${sha256}`))
  const key = `${hash.slice(0,8)}-${hash.slice(8,12)}-4${hash.slice(13,16)}-8${hash.slice(17,20)}-${hash.slice(20,32)}`
  const file = { key, sha256, size: bytes.length, filename: row.attachment_name }
  try {
    await loadPrivateFile(root, file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    const temp = await savePrivateFile(root, bytes)
    try {
      await link(join(root, temp.key), join(root, key))
    } finally {
      await unlink(join(root, temp.key))
    }
    await loadPrivateFile(root, file)
  }
  await store({ items: [file] })
}

export async function saveAttachmentBatch(root: string, files: { filename: string; bytes: Buffer }[], check: () => void) {
  const items: StoredAttachment[] = []
  try {
    for (const { filename, bytes } of files) {
      check()
      items.push({ filename, ...await savePrivateFile(root, bytes) })
    }
    check()
    return { items }
  } catch (error) {
    await Promise.all(items.map(item => unlink(join(root, item.key))))
    throw error
  }
}

export function observePrivateVolume(registry: Registry, root: string) {
  const name = "portal_private_files_threshold_percent"
  if (registry.getSingleMetric(name)) return
  registry.registerMetric(new Gauge({
    name,
    help: "Highest reached volume threshold (0, 70, 80, 90), or -1 when unavailable",
    registers: [],
    async collect() {
      try {
        this.set(diskStatus(await statfs(root), 0).threshold)
      } catch {
        this.set(-1)
      }
    },
  }))
}
