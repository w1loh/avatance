import { normalizeVersion } from "./version"

export interface NameGuess {
	base: string
	label: string | null
	version: string | null
}

const EXTENSION = /\.(zip|unitypackage|7z|rar|psd|clip|png|jpe?g|fbx|blend|spp)$/i
const VERSION =
	/[\s_\-.(（【[]*((?:v(?:er(?:sion)?)?\.?\s?)\d+(?:[._]\d+){0,2}|\d+(?:\.\d+){1,2}|20\d{4}(?:\d{2})?)[\s)）】\]]*$/i

export function guessName(fileName: string): NameGuess {
	let stem = fileName.normalize("NFC").replace(EXTENSION, "").trim()
	stem = stem.replace(/\s*\(\d{1,2}\)$/, "")
	const match = stem.match(VERSION)
	const base = match ? stem.slice(0, match.index).trim() : stem
	if (!match || !base) return { base: stem, label: null, version: null }
	return { base, label: match[1]!, version: normalizeVersion(match[1]!) }
}

export const nameKey = (value: string): string =>
	value
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "")
