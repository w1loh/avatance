import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { readMotions } from "../app/utils/motion/read.ts"
import { MOTIONS } from "../app/utils/motions.ts"
import { pack } from "../app/utils/recording.ts"
import { closeArms } from "./arms.ts"

const FILES = ["General", "MovementBasic", "MovementAdvanced", "Simulation"]
const CLIPS = {
	stand: "Idle_A",
	spread: "T-Pose",
	idle: "Idle_A",
	wave: "Waving",
	cheer: "Cheering",
	walk: "Walking_A",
	jog: "Running_A",
	crouch: "Crouching",
	sit: "Sit_Chair_Idle",
	lie: "Lie_Idle",
}
const AS_IS = new Set(["spread", "lie"])
const STILL = new Set(MOTIONS.filter(({ still }) => still).map(({ id }) => id))

const [folder] = process.argv.slice(2)
if (!folder) throw new Error("KayKit Character Animations の Rig_Medium の GLB があるフォルダを指定してください。")
const motions = FILES.flatMap((name) => {
	const file = `Rig_Medium_${name}.glb`
	return readMotions(file, new Uint8Array(readFileSync(join(folder, file))))
})
const freeze = (recording) => ({
	...recording,
	takes: new Map(
		[...recording.takes].map(([id, { frames, values }]) => {
			const first = values.slice(0, values.length / frames)
			return [id, { length: 1, frames: 2, values: Int16Array.of(...first, ...first) }]
		}),
	),
})
const found = Object.entries(CLIPS).map(([id, name]) => {
	const motion = motions.find(({ label }) => label === name)
	if (!motion) throw new Error(`${name} がありません。`)
	const recording = AS_IS.has(id) ? motion.recording : closeArms(motion.recording)
	return [id, pack(STILL.has(id) ? freeze(recording) : recording)]
})
const out = fileURLToPath(new URL("../app/assets/kaykit.json", import.meta.url))
writeFileSync(out, `${JSON.stringify(Object.fromEntries(found))}\n`)
