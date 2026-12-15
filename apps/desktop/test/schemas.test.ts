import { readFileSync } from "node:fs"
import { AvatanceFile, Envelope, IndexPayload } from "@avatance/shared"
import { expect, it } from "vitest"
import { z } from "zod"
import { Backup, open, parseCard } from "../server/lib/signing"

const root = `${import.meta.dirname}/../../../site/docs/public`

it.each([
	["avatance", ".avatance", AvatanceFile],
	["envelope", "index.json", Envelope],
	["payload", "index.json の payload", IndexPayload],
	["key", ".avatance-key", Backup],
])("%s のスキーマがサイトと一致する", async (name, title, type) => {
	const schema = z.toJSONSchema(type, { io: "input" })
	await expect(`${JSON.stringify({ title, ...schema }, null, 2)}\n`).toMatchFileSnapshot(
		`${root}/schemas/${name}.schema.json`,
	)
})

it("サイトの実例を検証できる", () => {
	const card = parseCard(readFileSync(`${root}/examples/outfit.avatance`, "utf8"))
	const payload = open(readFileSync(`${root}/examples/index.json`, "utf8"), card.publicKey)
	expect(payload).toMatchObject({ packageId: card.packageId, indexUrl: card.indexUrl })
})
