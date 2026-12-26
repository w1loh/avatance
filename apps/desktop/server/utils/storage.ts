import { existsSync, mkdirSync } from "node:fs"
import { cp, readdir, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
import type { RestoreResult } from "../../shared/types"
import { copyBackups } from "../lib/backups"
import { databaseFile } from "../lib/db"
import { UserError } from "../lib/errors"
import { applyRestore, prepareRestore } from "../lib/library-restore"
import { isDrivePath, isInside } from "../lib/paths"
import { type App, changeCount, closeApp, useApp } from "./app"
import { setDataDir } from "./data-dir"

const DATA = ["blobs", "built", "thumbnails"]

function assertIdle({ delivery, projects }: App, action: string): void {
	if (delivery.waiting().some((w) => !w.error))
		throw new UserError(`VCC・ALCOM への受け渡しの完了後に${action}してください。`, 409)
	if (projects.busy) throw new UserError(`プロジェクトの照合の完了後に${action}してください。`, 409)
}

export function restoreLibrary(name: string): RestoreResult {
	const app = useApp()
	const { lib } = app
	assertIdle(app, "復元")
	const restoration = prepareRestore(lib.store, name)
	lib.backup("restore")
	closeApp()
	applyRestore(lib.store, restoration)
	return { missing: restoration.missing }
}

export async function moveData(target: string): Promise<void> {
	const app = useApp()
	const { lib } = app
	if (!isDrivePath(target)) throw new UserError("ドライブ名から始まる場所を入力してください。")
	const from = resolve(lib.dataDir)
	const to = resolve(target)
	if (isInside(from, to)) throw new UserError("今の保存先とは別の場所を選択してください。")
	assertIdle(app, "変更")
	const existed = existsSync(to)
	if (existed && (await readdir(to)).length) throw new UserError("空のフォルダを選択してください。")
	const changes = changeCount(lib)
	try {
		mkdirSync(to, { recursive: true })
		for (const name of DATA) await cp(join(from, name), join(to, name), { recursive: true })
		await copyBackups(from, to)
		if (changeCount(lib) !== changes) throw new UserError("複製中に内容が変更されました。再度お試しください。", 409)
		lib.db.prepare("VACUUM INTO ?").run(databaseFile(to))
		setDataDir(to)
	} catch (error) {
		for (const path of [...DATA, "backups"].map((name) => join(to, name)).concat(databaseFile(to)))
			await rm(path, { recursive: true, force: true }).catch(() => {})
		if (error instanceof UserError) throw error
		throw new UserError("新しい場所への複製に失敗しました。空き容量と書き込み権限を確認してください。")
	}
	closeApp()
}
