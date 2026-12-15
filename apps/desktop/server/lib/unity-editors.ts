import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { parseJson } from "./json"
import { readObject } from "./projects/files"

export interface EditorRoots {
	programFiles: string
	appData: string
}

const EXE = ["Editor", "Unity.exe"]

async function installed(dir: string, editors: Map<string, string>): Promise<void> {
	for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
		const exe = join(dir, entry.name, ...EXE)
		if (entry.isDirectory() && !editors.has(entry.name) && existsSync(exe)) editors.set(entry.name, exe)
	}
}

export async function findEditors({ programFiles, appData }: EditorRoots): Promise<Map<string, string>> {
	const editors = new Map<string, string>()
	const hub = join(appData, "UnityHub")
	const listed = (await readObject(join(hub, "editors-v2.json")))?.data
	for (const entry of Array.isArray(listed) ? listed : []) {
		const version = typeof entry?.version === "string" ? entry.version : ""
		const exe = [entry?.location].flat().find((p): p is string => typeof p === "string")
		if (version && exe && existsSync(exe)) editors.set(version, exe)
	}
	await installed(join(programFiles, "Unity", "Hub", "Editor"), editors)
	const secondary = await readFile(join(hub, "secondaryInstallPath.json"), "utf8")
		.then(parseJson)
		.catch(() => null)
	if (typeof secondary === "string" && secondary) await installed(secondary, editors)
	return editors
}
