import { rmSync } from "node:fs"
import { VN3_LETTERS } from "@avatance/shared"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Library } from "../server/lib/library"
import { fillLicenses } from "../server/lib/library/licenses"
import { readVn3 } from "../server/lib/license"
import { pdfLines } from "../server/lib/pdf"
import { LICENSE_VALUES as VALUES, stream, tempDir, textPdf, unityPackage, vn3Pdf as vn3, zip } from "./fixtures"

describe("VN3 ライセンスの読み取り", () => {
	it("個別条件の値と許可の程度を読み取る", () => {
		const license = readVn3(vn3())!
		expect(license).toMatchObject({ kind: "vn3", base: "1.10", version: "1.02" })
		expect(license.special).toBeUndefined()
		expect(Object.keys(license.terms)).toEqual(VN3_LETTERS)
		expect(license.terms).toMatchObject({
			A: { level: "allow", text: VALUES.A },
			B: { level: "limited" },
			C: { level: "allow", text: "許可します" },
			E: { level: "deny" },
			F: { level: "limited" },
			R: { level: "ask" },
			S: { level: "allow" },
			V: { level: "allow" },
		})
	})

	it("特記事項を残す", () => {
		expect(readVn3(vn3("架空の特記事項です。"))!.special).toBe("架空の特記事項です。")
	})

	it("VN3 ライセンスではない PDF と壊れた PDF は読み取らない", () => {
		expect(readVn3(textPdf([{ text: "A. 架空の説明" }, { text: "許可します", colored: true }]))).toBeNull()
		expect(readVn3(Buffer.from("%PDF-1.4\n1 0 obj\n<</Length 999999>>\nstream\nxx"))).toBeNull()
		expect(pdfLines(Buffer.from("not a pdf"))).toEqual([])
	})
})

describe("同梱の利用規約", () => {
	let lib: Library
	beforeEach(() => {
		lib = new Library(tempDir())
	})
	afterEach(() => {
		lib.close()
		rmSync(lib.dataDir, { recursive: true, force: true })
	})

	it("ZIP の日本語の PDF を読み取り、リリースのファイルに記録する", async () => {
		const english = textPdf([{ text: "Terms" }])
		const data = await zip({ "docs/license_en.pdf": english, "docs/license_ja.pdf": vn3(), "a.txt": "x" })
		const file = await lib.files.importStream(stream(data), "outfit.zip")
		expect(file.inspection.license).toMatchObject({
			base: "1.10",
			document: { sha256: file.hash, path: "docs/license_ja.pdf" },
		})
		const releaseId = lib.releases.saveDraft({
			product: { name: "架空の衣装", shop: "架空のショップ" },
			label: "1.0",
			version: "1.0.0",
			files: [{ hash: file.hash, kind: "archive" }],
		})
		expect(lib.releases.get(releaseId).files[0]!.inspection.license).toMatchObject({ base: "1.10" })
		await lib.releases.finalize(releaseId, true)
		const { licenses } = lib.products.list()[0]!
		expect(licenses).toContain("性的表現 条件付き")
		expect(licenses).toContain("オンラインサービス内での第三者への利用の許諾 禁止")
		expect(licenses).toContain("個人利用 許可")
	})

	it("PDF のファイルそのものを読み取る", async () => {
		const file = await lib.files.importStream(stream(vn3()), "license.pdf")
		expect(file.inspection.license).toMatchObject({ base: "1.10", document: { sha256: file.hash } })
		expect(file.inspection.license!.document!.path).toBeUndefined()
	})

	it("PDF のファイルを後から読み取る", async () => {
		const file = await lib.files.importStream(stream(vn3()), "license.pdf")
		lib.run("UPDATE source_files SET inspection = json_remove(inspection, '$.license')")
		await fillLicenses(lib)
		expect(lib.files.get(file.hash).inspection.license).toMatchObject({ base: "1.10" })
	})

	it("unitypackage の中の PDF を読み取る", async () => {
		const pkg = await unityPackage({ "Assets/Outfit/License.pdf": vn3(), "Assets/Outfit/a.prefab": "x" })
		const file = await lib.files.importStream(stream(pkg), "outfit.unitypackage")
		expect(file.inspection.unityPackages[0]!.assets).toBe(2)
		expect(file.inspection.license).toMatchObject({
			base: "1.10",
			document: { sha256: file.hash, package: "", path: "Assets/Outfit/License.pdf" },
		})
	})

	it("ZIP の中の unitypackage の PDF を読み取る", async () => {
		const pkg = await unityPackage({ "Assets/Outfit/License.pdf": vn3(), "Assets/Outfit/fake.pdf": "x" })
		const file = await lib.files.importStream(stream(await zip({ "Outfit.unitypackage": pkg })), "outfit.zip")
		expect(file.inspection.license!.document).toEqual({
			sha256: file.hash,
			package: "Outfit.unitypackage",
			path: "Assets/Outfit/License.pdf",
		})
	})

	it("PDF のない ZIP には利用規約を記録しない", async () => {
		const file = await lib.files.importStream(stream(await zip({ "a.txt": "x" })), "plain.zip")
		expect(file.inspection.license).toBeNull()
	})
})
