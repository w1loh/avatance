import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { readMotions } from "../app/utils/motion/read.ts"
import { pack } from "../app/utils/recording.ts"

const CLIPS = { wave: "Waving", lie: "Lie_Idle" }
const [file] = process.argv.slice(2)
if (!file) throw new Error("Rig_Medium_Simulation.glb の場所を指定してください。")
const motions = readMotions("KayKit.glb", new Uint8Array(readFileSync(file)))
const found = Object.entries(CLIPS).map(([id, name]) => {
	const motion = motions.find(({ label }) => label === name)
	if (!motion) throw new Error(`${name} がありません。`)
	return [id, pack(motion.recording)]
})
const out = fileURLToPath(new URL("../app/assets/kaykit.json", import.meta.url))
writeFileSync(out, `${JSON.stringify(Object.fromEntries(found))}\n`)
