import { lstat, realpath } from "node:fs/promises"
import { dirname, isAbsolute, relative, sep } from "node:path"

export const isDrivePath = (path: string): boolean => /^[a-z]:[\\/]/i.test(path)

export function isInside(folder: string, path: string): boolean {
	const way = relative(folder, path)
	return way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way)
}

export async function realAncestor(path: string): Promise<string> {
	let at = path
	while (!(await lstat(at).catch(() => null)) && dirname(at) !== at) at = dirname(at)
	return realpath(at)
}

const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i

export const windowsSafeName = (name: string, fallback = "file"): string =>
	name
		.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
		.replace(/^[. ]+|[. ]+$/g, "")
		.replace(RESERVED_NAME, "_$1$2") || fallback
