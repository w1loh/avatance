import { randomBytes, randomInt } from "node:crypto"
import type { Library } from "."
import { UserError } from "../errors"
import { safeEqual, sha256 } from "../hash"
import { now } from "../time"

export class Access {
	private pairing: { code: string; expires: number; tries: number } | null = null

	constructor(private readonly lib: Library) {}

	vpmToken(): string {
		let token = this.lib.setting("vpmToken")
		if (!token) {
			token = randomBytes(32).toString("base64url")
			this.lib.setSetting("vpmToken", token)
		}
		return token
	}

	startPairing(): { code: string; expiresAt: number } {
		this.pairing = {
			code: String(randomInt(1_000_000)).padStart(6, "0"),
			expires: Date.now() + 5 * 60_000,
			tries: 0,
		}
		return { code: this.pairing.code, expiresAt: this.pairing.expires }
	}

	finishPairing(code: string, origin: string): string {
		const pairing = this.pairing
		if (!pairing || Date.now() > pairing.expires)
			throw new UserError("受付時間を超過しました。アプリでコードを再発行してください。", 403)
		if (pairing.tries >= 5)
			throw new UserError("入力の回数が上限に達しました。アプリでコードを再発行してください。", 403)
		pairing.tries++
		if (!safeEqual(code, pairing.code)) throw new UserError("コードが一致しません。", 403)
		this.pairing = null
		const token = randomBytes(32).toString("base64url")
		this.lib.setSetting("extension", JSON.stringify({ origin, tokenHash: sha256(token), pairedAt: now() }))
		return token
	}

	extension(): { origin: string; tokenHash: string; pairedAt: string } | null {
		const value = this.lib.setting("extension")
		return value ? JSON.parse(value) : null
	}

	checkExtension(origin: string, token: string): boolean {
		const paired = this.extension()
		return !!paired && paired.origin === origin && safeEqual(sha256(token), paired.tokenHash)
	}
}
