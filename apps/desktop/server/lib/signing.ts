import {
	createCipheriv,
	createDecipheriv,
	createPrivateKey,
	createPublicKey,
	generateKeyPairSync,
	type KeyObject,
	randomBytes,
	scrypt,
	sign,
	verify,
} from "node:crypto"
import { AvatanceFile, Envelope, IndexPayload } from "@avatance/shared"
import { z } from "zod"
import { UserError } from "./errors"
import { sha256 } from "./hash"
import { parseJson } from "./json"

const ALG = "ml-dsa-65"
const KDF = { N: 2 ** 17, r: 8, p: 1 }

export interface KeyPair {
	publicKey: string
	secret: Buffer
}

const encodePublic = (key: KeyObject) => `${ALG}:${key.export({ type: "spki", format: "der" }).toString("base64")}`
const readSecret = (secret: Buffer) => createPrivateKey({ key: secret, format: "der", type: "pkcs8" })

export function readPublicKey(text: string): KeyObject {
	try {
		const key = createPublicKey({
			key: Buffer.from(text.slice(ALG.length + 1), "base64"),
			format: "der",
			type: "spki",
		})
		if (text.startsWith(`${ALG}:`) && (key.asymmetricKeyType as string) === ALG && encodePublic(key) === text)
			return key
	} catch {}
	throw new UserError("公開鍵の形式が不正です。")
}

export function createKey(): KeyPair {
	const { publicKey, privateKey } = generateKeyPairSync(ALG as "ed25519")
	return { publicKey: encodePublic(publicKey), secret: privateKey.export({ type: "pkcs8", format: "der" }) }
}

export const publicOf = (secret: Buffer): string => encodePublic(createPublicKey(readSecret(secret)))

export function fingerprint(publicKey: string): string {
	const hash = sha256(Buffer.from(publicKey.slice(ALG.length + 1), "base64"))
	return hash.slice(0, 32).match(/.{4}/g)!.join(" ")
}

export function parseCard(text: string): AvatanceFile {
	let value
	try {
		value = parseJson(text) as { type?: unknown; schemaVersion?: unknown }
	} catch {}
	if (value?.type === "avatance" && typeof value.schemaVersion === "number" && value.schemaVersion > 1)
		throw new UserError("この .avatance の読み取りには新しいバージョンの Avatance が必要です。")
	const card = AvatanceFile.safeParse(value)
	if (!card.success) throw new UserError(".avatance の形式が不正です。")
	readPublicKey(card.data.publicKey)
	return card.data
}

export function seal(payload: IndexPayload, secret: Buffer): string {
	const text = JSON.stringify(IndexPayload.parse(payload))
	return `${JSON.stringify({ alg: ALG, payload: text, signature: sign(null, Buffer.from(text), readSecret(secret)).toString("base64") }, null, 2)}\n`
}

export function open(text: string, publicKey: string): IndexPayload {
	let envelope
	try {
		envelope = Envelope.parse(parseJson(text))
	} catch {
		throw new UserError("署名付きの配布インデックスではありません。")
	}
	if (
		!verify(
			null,
			Buffer.from(envelope.payload),
			readPublicKey(publicKey),
			Buffer.from(envelope.signature, "base64"),
		)
	) {
		throw new UserError("配布インデックスの署名が登録済みの公開鍵と一致しません。")
	}
	let value
	try {
		value = parseJson(envelope.payload) as { schemaVersion?: unknown } | null
	} catch {}
	if (typeof value?.schemaVersion === "number" && value.schemaVersion > 1)
		throw new UserError("この配布インデックスの読み取りには新しいバージョンの Avatance が必要です。")
	const payload = IndexPayload.safeParse(value)
	if (!payload.success) throw new UserError("配布インデックスの内容が不正です。")
	return payload.data
}

export const Backup = z.object({
	type: z.literal("avatance-key"),
	schemaVersion: z.literal(1),
	name: z.string().min(1).max(200),
	publicKey: z.string().max(8000),
	kdf: z.object({
		name: z.literal("scrypt"),
		N: z.literal(KDF.N),
		r: z.literal(KDF.r),
		p: z.literal(KDF.p),
		salt: z.string().max(100),
	}),
	iv: z.string().max(100),
	tag: z.string().max(100),
	data: z.string().max(10_000),
})

const derive = (passphrase: string, salt: Buffer) =>
	new Promise<Buffer>((resolve, reject) =>
		scrypt(passphrase.normalize("NFKC"), salt, 32, { ...KDF, maxmem: 256 * 1024 * 1024 }, (error, key) =>
			error ? reject(error) : resolve(key),
		),
	)

export async function lockKey(name: string, { publicKey, secret }: KeyPair, passphrase: string): Promise<string> {
	const salt = randomBytes(16)
	const iv = randomBytes(12)
	const cipher = createCipheriv("aes-256-gcm", await derive(passphrase, salt), iv)
	cipher.setAAD(Buffer.from(publicKey))
	const data = Buffer.concat([cipher.update(secret), cipher.final()])
	return `${JSON.stringify(
		{
			type: "avatance-key",
			schemaVersion: 1,
			name,
			publicKey,
			kdf: { name: "scrypt", ...KDF, salt: salt.toString("base64") },
			iv: iv.toString("base64"),
			tag: cipher.getAuthTag().toString("base64"),
			data: data.toString("base64"),
		} satisfies z.infer<typeof Backup>,
		null,
		2,
	)}\n`
}

export async function unlockKey(text: string, passphrase: string): Promise<KeyPair & { name: string }> {
	let backup
	try {
		backup = Backup.parse(parseJson(text))
	} catch {
		throw new UserError("鍵のバックアップの形式が不正です。")
	}
	const key = await derive(passphrase, Buffer.from(backup.kdf.salt, "base64"))
	try {
		const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(backup.iv, "base64"), { authTagLength: 16 })
		decipher.setAAD(Buffer.from(backup.publicKey))
		decipher.setAuthTag(Buffer.from(backup.tag, "base64"))
		const secret = Buffer.concat([decipher.update(Buffer.from(backup.data, "base64")), decipher.final()])
		if (publicOf(secret) !== backup.publicKey) throw new Error("mismatch")
		return { name: backup.name, publicKey: backup.publicKey, secret }
	} catch {
		throw new UserError("パスフレーズが一致しないか、バックアップが破損しています。")
	}
}
