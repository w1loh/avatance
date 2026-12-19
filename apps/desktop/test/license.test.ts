import { rmSync } from "node:fs"
import { VN3_LETTERS } from "@avatance/shared"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { Library } from "../server/lib/library"
import { productLicense } from "../server/lib/library/licenses"
import { readVn3 } from "../server/lib/license"
import { pdfLines } from "../server/lib/pdf"
import { stream, tempDir, textPdf, zip } from "./fixtures"

const VALUES: Record<string, string> = {
	A: "営利・非営利の目的問わず利用を許可します",
	B: "非営利の目的に限り利用を許可します",
	E: "許可しません",
	F: "許可します（ただし棲み分けはおこなうこと）",
	R: "権利者に個別に問い合わせて下さい",
	S: "営利・非営利の目的問わず配布等（頒布、送信を含む）を許可します",
	V: "不要ですがあると嬉しいです",
}

const vn3 = (special = "なし") =>
	textPdf([
		{ text: "架空の衣装利用規約" },
		{ text: "個別条件" },
		...VN3_LETTERS.flatMap((letter) => [
			{ text: `${letter}. 架空の項目の説明` },
			{ text: "（続き）" },
			{ text: VALUES[letter] ?? "許可します", colored: true },
		]),
		{ text: "3. 特記事項" },
		{ text: "X. 特記事項" },
		{ text: special, colored: true },
		{ text: "8. 利用規約のバージョン" },
		{ text: "1.02", colored: true },
		{
			text: "この利用規約は、VN3ライセンスVer.1.10に準拠したVN3ライセンス利用規約ジェネレータVer.1.11を利用して、",
		},
		{ text: "架空のショップ", colored: true },
		{ text: "によって作成されました。" },
	])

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

	it("ZIP の日本語の PDF を読み取り、商品詳細に表示する", async () => {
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
		const productId = lib.packages.get(lib.releases.get(releaseId).packageId).productId
		expect(productLicense(lib, productId)).toMatchObject({ source: "file", fileName: "outfit.zip" })
	})

	it("PDF のない ZIP には利用規約を記録しない", async () => {
		const file = await lib.files.importStream(stream(await zip({ "a.txt": "x" })), "plain.zip")
		expect(file.inspection.license).toBeNull()
	})
})
