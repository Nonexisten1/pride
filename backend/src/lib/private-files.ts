import { createHash, randomUUID } from "node:crypto"
import { open, readFile, statfs, unlink } from "node:fs/promises"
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
