export function scalar(text: string): string {
	const value = text
		.trim()
		.replace(/\\\r?\n\s*\\?/g, "")
		.replace(/\s*\r?\n\s*/g, " ")
	if (/^'.*'$/.test(value)) return value.slice(1, -1).replaceAll("''", "'")
	if (!/^".*"$/.test(value)) return value
	try {
		return JSON.parse(value.replace(/\\x([0-9a-f]{2})/gi, "\\u00$1"))
	} catch {
		return value.slice(1, -1)
	}
}
