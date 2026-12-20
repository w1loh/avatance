import { existsSync } from "node:fs"
import { isAbsolute, join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { readObject } from "./files"

function fromSettings(listed: unknown): string[] | null {
	return Array.isArray(listed) ? listed.filter((path): path is string => typeof path === "string") : null
}

function fromVrcGet(dir: string): string[] | null {
	const file = join(dir, "vrc-get", "vrc-get.db")
	if (!existsSync(file)) return null
	let db: DatabaseSync | undefined
	try {
		db = new DatabaseSync(file, { readOnly: true })
		return db
			.prepare("SELECT path FROM projects")
			.all()
			.flatMap((row) => (typeof row.path === "string" ? [row.path] : []))
	} catch {
		return null
	} finally {
		try {
			db?.close()
		} catch {}
	}
}

export async function alcomProjects(dir: string): Promise<{ paths: string[]; error: string | null }> {
	const file = join(dir, "settings.json")
	const settings = fromSettings((await readObject(file))?.userProjects)
	const vrcGet = fromVrcGet(dir)
	const paths = [...(settings ?? []), ...(vrcGet ?? [])].filter((path) => isAbsolute(path))
	const error =
		settings || vrcGet?.length
			? null
			: existsSync(file)
				? "VCC・ALCOM のプロジェクト一覧の読み取りに失敗しました。"
				: "VCC・ALCOM のプロジェクト一覧が見つかりません。"
	return { paths, error }
}
