export function assetChoice(path: string, value: number) {
	const at = path.lastIndexOf("/")
	return { label: path.slice(at + 1).replace(/\.\w+$/, ""), description: path.slice(0, Math.max(at, 0)), value }
}
