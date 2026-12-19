import type { Seller } from "."
import { type HostingAccount, type HostingState, WORKER_NAME, workersUrl } from "../../../shared/types"
import { UserError } from "../errors"
import type { Library } from "../library"
import type { Files } from "../site"
import { siteFiles } from "./assembly"
import {
	authorization,
	call,
	deploy,
	expired,
	type Fetch,
	redirectOf,
	requestTokens,
	revoke,
	type Tokens,
} from "./cloudflare"
import { ProfileInput } from "./inputs"
import type { Vault } from "./keys"

const KEY = "sellerCloudflare"
const PENDING_MS = 10 * 60_000

interface Saved {
	accountId: string | null
	accountName: string | null
	subdomain: string | null
	worker: string | null
	tokens: string
}

export interface HostingInput {
	accountId: string
	subdomain?: string
	worker: string
	replaceUrl?: boolean
}

function checkName(value: string | undefined, label: string): string {
	if (!value || !WORKER_NAME.test(value))
		throw new UserError(`${label}は半角の英小文字、数字、ハイフンで63文字までで入力してください。`)
	return value
}

export class Hosting {
	private readonly lib: Library
	private readonly pending = new Map<string, { verifier: string; port: number; at: number }>()
	private opened: { sealed: string; tokens: Tokens } | null = null
	private refreshing: Promise<string> | null = null

	constructor(
		private readonly seller: Seller,
		private readonly vault: Vault,
		private readonly request: Fetch,
	) {
		this.lib = seller.lib
	}

	private saved(): Saved | null {
		const text = this.lib.setting(KEY)
		return text ? JSON.parse(text) : null
	}

	private save(saved: Saved | null): void {
		this.lib.setSetting(KEY, saved && JSON.stringify(saved))
	}

	state(): HostingState | null {
		const saved = this.saved()
		if (!saved) return null
		const { accountId, accountName, subdomain, worker } = saved
		const url = worker && subdomain ? workersUrl(worker, subdomain) : null
		return {
			accountId,
			accountName,
			subdomain,
			worker,
			url,
			active: !!url && this.seller.profile.get()?.url === url,
		}
	}

	ready(): boolean {
		return !!this.state()?.active
	}

	begin(port: number): string {
		const now = Date.now()
		for (const [state, { at }] of this.pending) if (now - at > PENDING_MS) this.pending.delete(state)
		const { url, state, verifier } = authorization(port)
		this.pending.set(state, { verifier, port, at: now })
		return url
	}

	async finish(state: string, code: string): Promise<void> {
		const pending = this.pending.get(state)
		this.pending.delete(state)
		if (!pending || Date.now() - pending.at > PENDING_MS)
			throw new UserError("連携の手続きが無効か期限切れです。Avatance から再度連携してください。")
		const tokens = await requestTokens(this.request, {
			grant_type: "authorization_code",
			code,
			redirect_uri: redirectOf(pending.port),
			code_verifier: pending.verifier,
		})
		const old = this.saved()
		if (old) await this.forget(old)
		this.save({
			accountId: null,
			accountName: null,
			subdomain: null,
			worker: null,
			tokens: await this.seal(tokens),
		})
	}

	private async seal(tokens: Tokens): Promise<string> {
		return this.vault.protect(Buffer.from(JSON.stringify(tokens)))
	}

	private async open(saved: Saved): Promise<Tokens | null> {
		if (this.opened?.sealed === saved.tokens) return this.opened.tokens
		const data = await this.vault.unprotect(saved.tokens).catch(() => null)
		const tokens: Tokens | null = data && JSON.parse(data.toString("utf8"))
		if (tokens) this.opened = { sealed: saved.tokens, tokens }
		return tokens
	}

	private async token(): Promise<string> {
		const saved = this.saved()
		if (!saved) throw new UserError("Cloudflare と連携していません。", 409)
		const tokens = await this.open(saved)
		if (!tokens) throw new UserError("この PC では Cloudflare の連携を使用できません。連携し直してください。", 401)
		if (tokens.expiresAt - 60_000 > Date.now()) return tokens.access
		if (!tokens.refresh) throw expired()
		this.refreshing ??= this.refresh(tokens.refresh).finally(() => (this.refreshing = null))
		return this.refreshing
	}

	private async refresh(refresh: string): Promise<string> {
		const next = await requestTokens(this.request, { grant_type: "refresh_token", refresh_token: refresh })
		this.save({ ...this.saved()!, tokens: await this.seal({ ...next, refresh: next.refresh ?? refresh }) })
		return next.access
	}

	async accounts(): Promise<HostingAccount[]> {
		const token = await this.token()
		const list = await call<{ id: string; name: string }[]>(this.request, token, "GET", "/accounts")
		return Promise.all(
			list.map(async ({ id, name }) => ({ id, name, subdomain: await this.subdomainOf(token, id) })),
		)
	}

	private async account(id: string): Promise<HostingAccount> {
		const token = await this.token()
		const { name } = await call<{ name: string }>(this.request, token, "GET", `/accounts/${id}`).catch((error) => {
			throw error instanceof UserError && error.status === 404
				? new UserError("Cloudflare のアカウントが見つかりません。", 404)
				: error
		})
		return { id, name, subdomain: await this.subdomainOf(token, id) }
	}

	private subdomainOf(token: string, account: string): Promise<string | null> {
		return call<{ subdomain: string }>(this.request, token, "GET", `/accounts/${account}/workers/subdomain`).then(
			(r) => r.subdomain || null,
			(error) => {
				if (error instanceof UserError && error.status === 404) return null
				throw error
			},
		)
	}

	async configure(input: HostingInput): Promise<string> {
		checkName(input.worker, "Worker の名前")
		const profile = this.seller.profile.require()
		const account = await this.account(input.accountId)
		let subdomain = account.subdomain
		if (!subdomain) {
			const wanted = checkName(input.subdomain, "サブドメイン")
			subdomain = (
				await call<{ subdomain: string }>(
					this.request,
					await this.token(),
					"PUT",
					`/accounts/${account.id}/workers/subdomain`,
					{ subdomain: wanted },
				)
			).subdomain
		}
		const saved = this.saved()!
		const url = workersUrl(input.worker, subdomain)
		const ours =
			url === profile.url ||
			(saved.worker === input.worker && saved.accountId === account.id) ||
			this.publishedAt(url)
		if (!ours) {
			const scripts = await call<{ id: string }[]>(
				this.request,
				await this.token(),
				"GET",
				`/accounts/${account.id}/workers/scripts`,
			)
			if (scripts.some((s) => s.id === input.worker))
				throw new UserError("同じ名前の Worker がすでにあります。別の名前を入力してください。", 409)
		}
		if (profile.url && profile.url !== url && this.seller.profile.published() && !input.replaceUrl)
			throw new UserError("公開済みの商品があるため、公開 URL の変更の確認が必要です。", 409)
		await this.seller.profile.save(ProfileInput.parse({ ...profile, url }))
		this.save({ ...saved, accountId: account.id, accountName: account.name, subdomain, worker: input.worker })
		return url
	}

	private publishedAt(url: string): boolean {
		return !!this.lib.one(
			"SELECT 1 FROM seller_variants, json_each(envelope) WHERE envelope IS NOT NULL AND substr(json_each.key, 1, length(?1)) = ?1",
			url,
		)
	}

	async deploy(files: Files): Promise<void> {
		const saved = this.saved()
		if (!saved?.accountId || !saved.worker || !this.ready())
			throw new UserError("Cloudflare の公開先が未設定です。", 409)
		await deploy(this.request, await this.token(), saved.accountId, saved.worker, files)
	}

	async deployAll(): Promise<void> {
		const { files } = siteFiles(this.seller, this.seller.overview())
		if (!Object.keys(files).some((path) => path.endsWith(".json")))
			throw new UserError("公開可能なバリエーションがありません。先に書き出してください。", 409)
		await this.deploy(files)
	}

	private async forget(saved: Saved): Promise<void> {
		const tokens = await this.open(saved)
		if (tokens) await revoke(this.request, tokens.refresh ?? tokens.access)
	}

	async disconnect(): Promise<void> {
		const saved = this.saved()
		if (!saved) return
		await this.forget(saved)
		this.save(null)
	}
}
