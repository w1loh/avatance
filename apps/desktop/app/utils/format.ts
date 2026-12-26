export const formatSize = (size: number) =>
	size >= 1e9
		? `${(size / 1e9).toFixed(2)} GB`
		: size >= 1e6
			? `${(size / 1e6).toFixed(1)} MB`
			: `${Math.max(1, Math.round(size / 1e3))} KB`
export const host = (url: string) => URL.parse(url)?.host ?? url
export const formatDate = (value: string | null) => (value ? new Date(value).toLocaleDateString("ja-JP") : "")
export const formatDateTime = (value: string) =>
	new Date(value).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" })
export const shortList = (names: string[], limit = 5) =>
	names.slice(0, limit).join("、") + (names.length > limit ? ` ほか${names.length - limit}` : "")
export const foldText = (text: string) =>
	text
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
