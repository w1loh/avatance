import { afterEach, beforeEach, expect, it } from "vitest"
import { programAlert, programRows } from "../app/utils/programs"
import { Library } from "../server/lib/library"
import { readProgram, scanProgram } from "../server/lib/programs"
import { ProgressLog } from "../server/lib/progress"
import { programReport } from "../server/lib/projects/programs"
import { stream, tempDir, unityPackage } from "./fixtures"

it("自動で動く記述と、できることの記述を読む", () => {
	expect(scanProgram("[InitializeOnLoad] class A { static A() { new HttpClient(); } }")).toEqual({
		auto: ["load"],
		powers: ["network"],
	})
	expect(scanProgram("[UnityEditor.Callbacks.DidReloadScripts]\nstatic void B() { Process.Start(path); }")).toEqual({
		auto: ["load"],
		powers: ["process"],
	})
	expect(scanProgram("class C : AssetPostprocessor {} [ExecuteAlways] class D {}").auto).toEqual(["import", "scene"])
	expect(scanProgram("Environment.GetFolderPath(x); Assembly.Load(b); RegistryKey k;").powers).toEqual([
		"outside",
		"registry",
		"load",
	])
	expect(scanProgram(`var a = "${"QUJD".repeat(200)}";`).powers).toEqual(["hidden"])
})

it("コメントと文字列の中は対象にしない", () => {
	const text = `// [InitializeOnLoad]
/* Process.Start */
class A { string a = "HttpClient // \\" WebClient"; string b = @"c:\\""Assembly.Load"; char c = '"'; }`
	expect(scanProgram(text)).toEqual({ auto: [], powers: [] })
	expect(scanProgram(`${text}\n[InitializeOnLoad] class B {}`).auto).toEqual(["load"])
})

it("プログラム以外と、UTF-16 のプログラムを区別する", () => {
	expect(readProgram(Buffer.from("%YAML 1.1\nInitializeOnLoad"))).toBeNull()
	expect(readProgram(Buffer.from([1, 0, 2, 0]))).toBeNull()
	const wide = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("[InitializeOnLoad]", "utf16le")])
	expect(readProgram(wide)?.auto).toEqual(["load"])
})

it("細工されたプログラムでも短時間で読み終える", () => {
	const started = performance.now()
	for (const text of ["/*", '"', '@"', '"""', "AppDomain ", "Process ", "new ", "\\", "'"])
		scanProgram(text.repeat(200_000))
	expect(performance.now() - started).toBeLessThan(3000)
})

let lib: Library
beforeEach(() => {
	lib = new Library(tempDir())
})
afterEach(() => lib.close())

async function add(files: Record<string, string>) {
	const { hash } = await lib.files.importStream(stream(await unityPackage(files)), "A.unitypackage")
	await lib.assetIndex.index(new ProgressLog(), [hash])
	return { hash, entry: "" }
}

it("導入済みのバージョンにない記述を示す", async () => {
	const quiet = "[InitializeOnLoad] class A {}"
	const old = await add({ "Assets/T/A.cs": quiet, "Assets/T/a.png": "1" })
	const next = await add({
		"Assets/T/A.cs": `${quiet} class B { WebClient c; }`,
		"Assets/T/a.png": "2",
		"Assets/T/b.dll": "MZ",
	})
	const first = programReport(lib, [next], [])!
	expect(first).toMatchObject({
		total: 2,
		auto: [{ kind: "load", paths: ["Assets/T/A.cs"], fresh: false }],
		powers: [{ kind: "network", fresh: false }],
		opaque: { count: 1, fresh: false },
	})
	expect(programAlert(first)).toContain("自動で動くプログラムを含み")
	const update = programReport(lib, [next], [old])!
	expect([update.auto[0]!.fresh, update.powers[0]!.fresh, update.opaque.fresh]).toEqual([false, true, true])
	expect(programAlert(update)).toBe("導入済みのバージョンにはない記述が加わっています：外部との通信、DLL など")
	expect(programRows(update)).toHaveLength(3)
	expect(programAlert(programReport(lib, [old], [next])!)).toBe("")
	expect(programReport(lib, [await add({ "Assets/T/a.png": "1" })], [])).toBeNull()
})
