import { readFile, stat } from "node:fs/promises"
import { License, licenseLevel, VN3_LETTERS, type Vn3Letter } from "@avatance/shared"
import { ZipReader } from "./archive"
import { pdfLines, type TextLine } from "./pdf"

export const PDF_LIMIT = 16 * 1024 * 1024
const CANDIDATE_LIMIT = 6
const TRANSLATED = /(^|[^a-z])(en|eng|english|ko|kr|korean|zh|cn|tw|chinese)([^a-z]|$)/i
const NONE = /^(なし|無し|特になし|ありません)?$/

const join = (lines: TextLine[]) => lines.map((l) => l.text.trim()).join("")

export function readVn3(pdf: Buffer): License | null {
	let lines: TextLine[]
	try {
		lines = pdfLines(pdf).filter((l) => l.text.trim())
	} catch {
		return null
	}
	const footer = /VN3ライセンス\s*Ver\.?\s*(\d+(?:\.\d+)*)\s*に準拠/.exec(lines.map((l) => l.text).join(""))
	if (!footer) return null
	const values = new Map<string, TextLine[]>()
	let letter: string | null = null
	let started = false
	let version: string | undefined
	let versionNext = false
	for (const line of lines) {
		if (!line.colored) {
			const head = /^\s*([A-X])[.．]\s*\S/.exec(line.text)
			if (head && !values.has(head[1]!)) {
				letter = head[1]!
				values.set(letter, [])
				started = false
			} else if (started) letter = null
			versionNext = /^\s*8[.．]\s*利用規約のバージョン/.test(line.text)
			continue
		}
		if (versionNext) {
			version = line.text.trim()
			versionNext = false
		}
		if (letter) {
			values.get(letter)!.push(line)
			started = true
		}
	}
	const terms: Partial<Record<Vn3Letter, { level: string; text: string }>> = {}
	for (const key of VN3_LETTERS) {
		const text = join(values.get(key) ?? [])
		if (text) terms[key] = { level: licenseLevel(key, text), text }
	}
	if (Object.keys(terms).length < VN3_LETTERS.length - 3) return null
	const special = join(values.get("X") ?? [])
	const parsed = License.safeParse({
		kind: "vn3",
		base: footer[1],
		version,
		terms,
		special: NONE.test(special) ? undefined : special,
	})
	return parsed.success ? parsed.data : null
}

export interface PdfCandidate {
	path: string
	document: NonNullable<License["document"]>
	read: () => Promise<Buffer>
}

export const zipPdfs = (zip: ZipReader, hash: string): PdfCandidate[] =>
	zip.contents
		.filter((e) => /\.pdf$/i.test(e.path) && e.size <= PDF_LIMIT)
		.map((e) => ({ path: e.path, document: { sha256: hash, path: e.path }, read: () => zip.read(e, PDF_LIMIT) }))

export const packagePdfs = (pdfs: { path: string; data: Buffer }[], hash: string, source: string): PdfCandidate[] =>
	pdfs.map(({ path, data }) => ({ path, document: { sha256: hash, package: source, path }, read: async () => data }))

export async function filePdfs(path: string, name: string, hash: string): Promise<PdfCandidate[]> {
	if ((await stat(path)).size > PDF_LIMIT) return []
	return [{ path: name, document: { sha256: hash }, read: () => readFile(path) }]
}

export async function findLicense(pdfs: PdfCandidate[]): Promise<License | null> {
	const candidates = pdfs
		.sort((a, b) => Number(TRANSLATED.test(a.path)) - Number(TRANSLATED.test(b.path)))
		.slice(0, CANDIDATE_LIMIT)
	for (const candidate of candidates) {
		if (TRANSLATED.test(candidate.path) && candidates.some((c) => !TRANSLATED.test(c.path))) break
		try {
			const license = readVn3(await candidate.read())
			if (license) return { ...license, document: candidate.document }
		} catch {}
	}
	return null
}
