import { randomUUID } from "node:crypto"
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { Readable } from "node:stream"
import { buffer } from "node:stream/consumers"
import { Envelope, IndexPayload } from "@avatance/shared"
import { ZipFile } from "yazl"
import type { SellerProfile } from "../../shared/types"
import { UserError } from "./errors"
import { isInside, realAncestor } from "./paths"
import { isThumbnail, THUMBNAIL_FILE } from "./webp"

export const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/
const MARK = '<meta name="generator" content="Avatance">'
const MAX_BYTES = 8 * 1024 * 1024
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export type Files = Record<string, string | Buffer>

async function readBytes(path: string): Promise<Buffer | null> {
	const info = await lstat(path).catch(() => null)
	if (!info) return null
	if (!info.isFile() || info.size > MAX_BYTES)
		throw new UserError(`出力先に、上書き不可の項目があります（${path}）。`, 409)
	return readFile(path)
}
const read = async (path: string): Promise<string | null> => (await readBytes(path))?.toString("utf8") ?? null

function parse(text: string): IndexPayload | null {
	try {
		return IndexPayload.parse(JSON.parse(Envelope.parse(JSON.parse(text)).payload))
	} catch {
		return null
	}
}

const OUTSIDE = "出力先の外への書き込みは不可能です。"

export class Output {
	private constructor(readonly root: string) {}

	static async open(folder: string): Promise<Output> {
		try {
			await mkdir(folder, { recursive: true })
			return new Output(await realpath(folder))
		} catch {
			throw new UserError("出力先フォルダを開けません。場所と書き込み権限を確認してください。")
		}
	}

	private async place(path: string, create = false): Promise<string> {
		const parts = path.split("/")
		const name = parts.pop()!
		if (
			!["index.json", "index.html", THUMBNAIL_FILE].includes(name) ||
			parts.length > 2 ||
			!parts.every((part) => SLUG.test(part))
		)
			throw new UserError("出力先の指定が不正です。")
		const target = join(this.root, ...parts, name)
		const outside = async () => !isInside(this.root, await realAncestor(dirname(target)))
		if (await outside()) throw new UserError(OUTSIDE)
		if (create) {
			await mkdir(dirname(target), { recursive: true })
			if (await outside()) throw new UserError(OUTSIDE)
		}
		return target
	}

	async sequence(path: string, packageId: string): Promise<number> {
		const text = await read(await this.place(path))
		const payload = text && parse(text)
		return payload && payload.packageId === packageId ? payload.sequence : 0
	}

	async check(paths: string[]): Promise<void> {
		for (const path of paths.filter((p) => p !== "index.html")) {
			const data = await readBytes(await this.place(path))
			if (data && !(path.endsWith(THUMBNAIL_FILE) ? isThumbnail(data) : parse(data.toString("utf8"))))
				throw new UserError(
					`出力先に Avatance 以外で作成された ${path} があります。移動後に再度書き出してください。`,
					409,
				)
		}
	}

	async image(path: string): Promise<Buffer | null> {
		return readBytes(await this.place(path)).catch(() => null)
	}

	async write(files: Files): Promise<boolean> {
		await this.check(Object.keys(files))
		let kept = false
		for (const [path, body] of Object.entries(files)) {
			const target = await this.place(path, true)
			const before = await readBytes(target)
			if (path === "index.html" && before && !before.toString("utf8").includes(MARK)) {
				kept = true
				continue
			}
			if (before?.equals(Buffer.from(body as string))) continue
			const temp = join(dirname(target), `.${randomUUID()}.tmp`)
			try {
				await writeFile(temp, body, { flag: "wx" })
				await rename(temp, target)
			} catch {
				throw new UserError("出力先への書き込みに失敗しました。空き容量と書き込み権限を確認してください。", 507)
			} finally {
				await rm(temp, { force: true })
			}
		}
		return kept
	}

	async indexes(): Promise<[string, string][]> {
		const folders = async (dir: string) =>
			(await readdir(dir, { withFileTypes: true }))
				.filter((e) => e.isDirectory() && SLUG.test(e.name))
				.map((e) => e.name)
		const found: [string, string][] = []
		for (const item of await folders(this.root)) {
			for (const variant of await folders(join(this.root, item))) {
				const path = `${item}/${variant}/index.json`
				const text = await read(await this.place(path)).catch(() => null)
				if (text !== null) found.push([path, text])
			}
		}
		return found
	}
}

export function zipFiles(files: Files): Promise<Buffer> {
	const zip = new ZipFile()
	for (const [path, body] of Object.entries(files)) zip.addBuffer(Buffer.from(body as string), path)
	zip.end()
	return buffer(zip.outputStream as Readable)
}

export interface Listed {
	name: string
	variants: { name: string; path: string; version: string }[]
}

export const indexPage = (profile: SellerProfile, items: Listed[]): string => `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
${MARK}
<title>${escapeHtml(profile.name)}</title>
<style>
:root { color-scheme: light dark; --line: light-dark(#d9d9d6, #3a3a3a); --muted: light-dark(#666663, #a0a09d) }
body { margin: 0; padding: 48px 24px; background: light-dark(#fcfcfb, #1c1c1c); color: light-dark(#1d1d1b, #e4e4e2); font: 15px/1.8 "Yu Gothic UI", "Hiragino Sans", system-ui, sans-serif }
main { max-width: 760px; margin: 0 auto }
h1 { margin: 0; font-size: 22px; font-weight: 600 }
h2 { margin: 40px 0 8px; font-size: 15px; font-weight: 600 }
p { margin: 8px 0 }
p, td small { color: var(--muted) }
table { width: 100%; border-collapse: collapse }
td { padding: 8px 12px 8px 0; border-top: 1px solid var(--line); overflow-wrap: anywhere }
td + td { width: 96px; padding-right: 0; text-align: right; font-variant-numeric: tabular-nums }
td small { display: block; font: 12px/1.6 Consolas, monospace }
tr.item td { padding-top: 20px; border-top: 0; font-weight: 600 }
tr.item:first-child td { padding-top: 4px }
tr.item + tr td { border-top-color: currentcolor }
</style>
</head>
<body>
<main>
<h1>${escapeHtml(profile.name)}</h1>
<p>${escapeHtml(profile.author)}</p>
<p>VRChat 向け素材の管理アプリ Avatance が読み取る、更新情報の配布ページです。商品のファイルは含まれていません。</p>
<h2>購入者の手順</h2>
<p>BOOTH の購入済みの商品から .avatance ファイルをダウンロードし、Avatance に登録してください。登録後は新しいバージョンを自動で確認します。</p>
<h2>配布中の商品</h2>
<table>
${items
	.map(
		(item) => `<tr class="item"><td colspan="2">${escapeHtml(item.name)}</td></tr>
${item.variants.map((v) => `<tr><td>${escapeHtml(v.name)}<small>${escapeHtml(v.path)}</small></td><td>${escapeHtml(v.version)}</td></tr>`).join("\n")}`,
	)
	.join("\n")}
</table>
</main>
</body>
</html>
`
