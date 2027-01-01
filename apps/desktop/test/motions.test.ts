import { rmSync } from "node:fs"
import { afterEach, beforeEach, expect, it } from "vitest"
import { arrange } from "../app/utils/motions"
import { pack, unpack, type Recording } from "../app/utils/recording"
import { listBackups } from "../server/lib/backups"
import { Library } from "../server/lib/library"
import { applyRestore, prepareRestore } from "../server/lib/library-restore"
import { tempDir } from "./fixtures"

let lib: Library
beforeEach(() => {
	lib = new Library(tempDir())
})
afterEach(() => {
	lib.close()
	rmSync(lib.dataDir, { recursive: true, force: true })
})

const values = Int16Array.from({ length: 2000 * 7 }, (_, i) => (i * 37) % 65_536)
const source: Recording = {
	roles: ["hips"],
	limbs: { upperArmL: [1, 0, 0] },
	takes: new Map([["file", { length: 2, frames: 2000, values }]]),
}
const add = (...names: string[]) =>
	lib.motions.add(names.map((name) => ({ name, still: false, recording: pack(source) })))

it("追加した動きを元の値のまま読み出す", () => {
	const [id] = add("手を振る")
	expect(lib.motions.list()).toEqual([{ id, name: "手を振る", still: false }])
	const { takes, ...rest } = unpack(id!, lib.motions.recording(id!))
	expect(rest).toEqual({ roles: source.roles, limbs: source.limbs })
	expect([...takes]).toEqual([[id, { length: 2, frames: 2000, values }]])
})

it("名前の変更と削除を画面に反映する", () => {
	const [id, other] = add("A", "B")
	const before = lib.revisions().settings
	lib.motions.rename(id!, "C")
	lib.motions.delete(other!)
	expect(lib.revisions().settings).toBe(before + 2)
	expect(lib.motions.list().map(({ name }) => name)).toEqual(["C"])
	expect(() => lib.motions.recording(other!)).toThrow("動きが見つかりません")
	expect(() => lib.motions.rename(other!, "D")).toThrow("動きが見つかりません")
})

it("並び順と非表示を別々に変更する", () => {
	lib.motions.arrange({ order: ["walk", "idle"] })
	lib.motions.arrange({ hide: "idle" })
	lib.motions.arrange({ hide: "idle" })
	expect(lib.motions.layout()).toEqual({ order: ["walk", "idle"], hidden: ["idle"] })
	lib.motions.arrange({ show: "idle" })
	expect(lib.motions.layout()).toEqual({ order: ["walk", "idle"], hidden: [] })
})

it("並び順にない動きは末尾に置く", () => {
	const ids = ["a", "b", "c", "d"].map((id) => ({ id }))
	expect(arrange(ids, ["c", "gone", "a"]).map(({ id }) => id)).toEqual(["c", "a", "b", "d"])
	expect(arrange(ids, [])).toEqual(ids)
})

it("ライブラリを復元しても追加した動きは変わらない", () => {
	const dir = lib.dataDir
	add("前")
	lib.backup()
	lib.motions.delete(lib.motions.list()[0]!.id)
	add("後")
	lib.motions.arrange({ hide: "idle" })
	const restoration = prepareRestore(lib.store, listBackups(dir)[0]!.name)
	lib.close()
	applyRestore(lib.store, restoration)
	lib = new Library(dir)
	expect(lib.motions.list().map(({ name }) => name)).toEqual(["後"])
	expect(lib.motions.layout().hidden).toEqual(["idle"])
})
