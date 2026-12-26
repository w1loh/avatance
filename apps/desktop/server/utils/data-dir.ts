import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"

export const configDir = () => process.env.AVATANCE_DATA_DIR || join(process.env.LOCALAPPDATA || homedir(), "Avatance")
const configFile = () => join(configDir(), "config.json")

export function dataDir(): string {
	try {
		const { dataDir: dir } = JSON.parse(readFileSync(configFile(), "utf8"))
		if (typeof dir === "string" && isAbsolute(dir)) return dir
	} catch {}
	return configDir()
}

export function setDataDir(dir: string): void {
	mkdirSync(configDir(), { recursive: true })
	writeFileSync(configFile(), JSON.stringify({ dataDir: dir }))
}
