import { deflateSync } from "node:zlib"

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVW".split("")
const VALUES = {
	A: "営利・非営利の目的問わず利用を許可します",
	B: "非営利の目的に限り利用を許可します",
	E: "許可しません",
	F: "許可しません",
	M: "許可しません",
	N: "許可しません",
	R: "権利者に個別に問い合わせて下さい",
	S: "許可しません",
	V: "不要ですがあると嬉しいです",
}

function textPdf(lines) {
	const hex = (text) => Buffer.from(text, "utf16le").swap16().toString("hex")
	const content = lines
		.map(
			({ text, colored }, i) =>
				`${colored ? "0 0 1" : "0 0 0"} rg BT /F1 10 Tf 1 0 0 1 40 ${800 - i * 12} Tm <${hex(text)}> Tj ET`,
		)
		.join("\n")
	const cmap = "begincmap\n1 beginbfrange\n<0000> <FFFF> <0000>\nendbfrange\nendcmap"
	const stream = (id, data, extra = "") =>
		Buffer.concat([
			Buffer.from(`${id} 0 obj\n<</Length ${data.length}${extra}>>\nstream\n`),
			data,
			Buffer.from("\nendstream\nendobj\n"),
		])
	return Buffer.concat([
		Buffer.from("%PDF-1.4\n1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj\n"),
		Buffer.from("2 0 obj\n<</Type /Pages /Kids [3 0 R] /Count 1>>\nendobj\n"),
		Buffer.from(
			"3 0 obj\n<</Type /Page /Parent 2 0 R /Resources <</Font <</F1 4 0 R>>>> /Contents 6 0 R>>\nendobj\n",
		),
		Buffer.from("4 0 obj\n<</Type /Font /Subtype /Type0 /Encoding /Identity-H /ToUnicode 5 0 R>>\nendobj\n"),
		stream(5, Buffer.from(cmap)),
		stream(6, deflateSync(Buffer.from(content)), " /Filter /FlateDecode"),
		Buffer.from("%%EOF\n"),
	])
}

export const vn3Pdf = (name, shop) =>
	textPdf([
		{ text: `${name}利用規約` },
		{ text: "個別条件" },
		...LETTERS.flatMap((letter) => [
			{ text: `${letter}. 架空の項目の説明` },
			{ text: "（続き）" },
			{ text: VALUES[letter] ?? "許可します", colored: true },
		]),
		{ text: "3. 特記事項" },
		{ text: "X. 特記事項" },
		{ text: "なし", colored: true },
		{ text: "8. 利用規約のバージョン" },
		{ text: "1.00", colored: true },
		{
			text: "この利用規約は、VN3ライセンスVer.1.10に準拠したVN3ライセンス利用規約ジェネレータVer.1.11を利用して、",
		},
		{ text: shop, colored: true },
		{ text: "によって作成されました。" },
	])
