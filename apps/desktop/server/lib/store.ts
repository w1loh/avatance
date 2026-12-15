import { createHash, randomUUID } from "node:crypto"
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import { mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { Transform, type Readable } from "node:stream"
import { pipeline } from "node:stream/promises"

export class FileStore {
	constructor(readonly root: string) {
		for (const dir of ["blobs", "built", "tmp", "thumbnails"]) mkdirSync(join(root, dir), { recursive: true })
	}

	blobPath(hash: string): string {
		if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("invalid hash")
		return join(this.root, "blobs", hash.slice(0, 2), hash)
	}

	builtPath(releaseId: string): string {
		if (!/^[\w.-]+$/.test(releaseId)) throw new Error("invalid release id")
		return join(this.root, "built", `${releaseId}.zip`)
	}

	has(hash: string): boolean {
		return existsSync(this.blobPath(hash))
	}

	tempDir(): Promise<string> {
		return mkdtemp(join(this.root, "tmp", "work-"))
	}

	async add(source: Readable): Promise<{ hash: string; size: number }> {
		const temp = join(this.root, "tmp", randomUUID())
		const digest = createHash("sha256")
		let size = 0
		try {
			await pipeline(
				source,
				new Transform({
					transform(chunk: Buffer, _encoding, done) {
						digest.update(chunk)
						size += chunk.length
						done(null, chunk)
					},
				}),
				createWriteStream(temp, { flags: "wx" }),
			)
			const hash = digest.digest("hex")
			const target = this.blobPath(hash)
			if (!existsSync(target)) {
				mkdirSync(join(target, ".."), { recursive: true })
				await rename(temp, target).catch((error) => {
					if (!existsSync(target)) throw error
				})
			}
			return { hash, size }
		} finally {
			await rm(temp, { force: true })
		}
	}

	addFile(path: string) {
		return this.add(createReadStream(path))
	}

	async remove(hash: string): Promise<void> {
		await rm(this.blobPath(hash), { force: true })
	}

	cleanTemp(): void {
		const dir = join(this.root, "tmp")
		for (const name of readdirSync(dir)) {
			try {
				rmSync(join(dir, name), { recursive: true, force: true })
			} catch {}
		}
	}

	async usage(): Promise<{ blobs: number; built: number }> {
		const sum = async (dir: string): Promise<number> => {
			let total = 0
			for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
				if (entry.isFile())
					total += (await stat(join(entry.parentPath, entry.name)).catch(() => null))?.size ?? 0
			}
			return total
		}
		return { blobs: await sum(join(this.root, "blobs")), built: await sum(join(this.root, "built")) }
	}
}

export const markDownloaded = (path: string): Promise<void> =>
	writeFile(`${path}:Zone.Identifier`, "[ZoneTransfer]\r\nZoneId=3\r\n").catch(() => {})

export async function hashFile(path: string, onRead?: (size: number) => void): Promise<string> {
	const digest = createHash("sha256")
	const source = createReadStream(path)
	if (onRead) source.on("data", (chunk) => onRead(chunk.length))
	await pipeline(source, digest)
	return digest.digest("hex")
}
