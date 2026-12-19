import { compareVersions, guessName, isSemver, type Placement } from "@avatance/shared"
import type {
	ExportResult,
	Revisions,
	SellerData,
	SellerItem,
	SellerProfile,
	SellerVariant,
	SellerVersion,
} from "~~/shared/types"
import type { Outcome } from "~/types"

export type SellerTab = "items" | "shop"
export interface NewItem {
	name: string
	slug?: string
	keyId?: string | null
	category?: string
	tags?: string[]
	adult?: boolean
	thumbnail?: string | null
}
export interface DraftChange {
	version?: string
	description?: string
	deps?: Record<string, string>
	placement?: Placement | null
	files?: { sha256: string; url?: string }[]
}

type SellerState = SellerData & { revisions: Revisions }

const data = shallowRef<SellerState | null>(null)
const tab = ref<SellerTab>("items")
const itemId = ref<string | null>(null)
const variantId = ref<string | null>(null)
const exported = ref<ExportResult | null>(null)
const busy = ref(false)
const variants = computed(() => data.value?.items.flatMap((item) => item.variants) ?? [])
const itemKeys = computed(() => [
	{ label: "ショップ鍵を使用", value: null as string | null },
	...(data.value?.keys.filter((k) => k.id !== data.value!.shopKeyId).map((k) => ({ label: k.name, value: k.id })) ??
		[]),
])
const variant = computed(() => variants.value.find((v) => v.id === variantId.value))
const item = computed(() => data.value?.items.find((i) => i.id === itemId.value) ?? data.value?.items[0])
watch(variant, (value) => {
	if (value) itemId.value = value.itemId
})
export const sellerImage = (hash: string | null) => hash && `/api/seller/images/${hash}`
let queue: Promise<unknown> = Promise.resolve()

async function load() {
	data.value = share(data.value, await api<SellerState>("GET", "/seller"))
}

const isFresh = () => !!data.value && data.value.revisions.seller === useSync().revisions.value?.seller

function replaceVersion(variantId: string, next: SellerVersion) {
	const current = data.value
	if (!current) return
	data.value = {
		...current,
		items: current.items.map((item) =>
			item.variants.some((v) => v.id === variantId)
				? {
						...item,
						variants: item.variants.map((v) =>
							v.id === variantId
								? {
										...v,
										versions: v.versions.map((version) =>
											version.id === next.id ? next : version,
										),
									}
								: v,
						),
					}
				: item,
		),
	}
}

function openItem(target: SellerItem) {
	itemId.value = target.id
	variantId.value = target.variants.length === 1 ? target.variants[0]!.id : null
}

function act<T>(run: () => Promise<T>, done?: string) {
	return useNotice().attempt(async () => {
		const result = await run()
		await load()
		return result
	}, done)
}

async function confirmUrl(next: string): Promise<{ ok: boolean; replace: boolean }> {
	const current = data.value?.profile?.url
	const open = variants.value.filter((v) => v.exportedAt && !v.customUrl).length
	const replace = !!current && !!next && !!open && next !== current
	if (!replace) return { ok: true, replace }
	const ok = await useModals().ask(
		`公開済みの${open}件のバリエーションで、公開 URL を変更します。書き出し後に以前の公開先への移転情報の配置と、BOOTH の .avatance の差し替えが必要です。`,
		"変更",
		false,
	)
	return { ok, replace }
}

async function saveProfile(patch: Partial<SellerProfile>): Promise<Outcome<unknown>> {
	const url = patch.url?.trim()
	if (url !== undefined && !(await confirmUrl(url && url.replace(/\/*$/, "/"))).ok) return { ok: false }
	const next = { name: "", author: "", prefix: "", url: "", output: "", ...data.value?.profile, ...patch }
	return act(() => api("POST", "/seller", next), "保存しました。")
}

function openShop(section?: string) {
	tab.value = "shop"
	if (section) void nextTick(() => document.getElementById(section)?.scrollIntoView({ block: "start" }))
}

async function disconnect(
	message = "Cloudflare との連携を解除します。公開済みのファイルは Cloudflare に残ります。",
): Promise<Outcome<unknown>> {
	if (!(await useModals().ask(message, "解除", false))) return { ok: false }
	return act(() => api("DELETE", "/seller/hosting"), "連携を解除しました。")
}

const publish = () => act(() => api("POST", "/seller/hosting/deploy"), "Cloudflare に公開しました。")

function saveDraft(target: SellerVariant, draft: SellerVersion | undefined, change: DraftChange) {
	const latest = target.versions.find((v) => v.state !== "draft")
	const {
		version = "",
		description = "",
		deps = {},
		placement = null,
		files = [],
	} = draft ?? { deps: latest?.deps, placement: latest?.placement }
	const next = {
		id: draft?.id,
		version,
		description,
		deps,
		placement,
		files: files.map(({ sha256, url }) => ({ sha256, url })),
		...change,
	}
	if (draft) {
		const { files: rows, ...rest } = change
		replaceVersion(target.id, {
			...draft,
			...rest,
			files: rows
				? rows.map((row) => ({
						...(draft.files.find((f) => f.sha256 === row.sha256) ?? {
							name: "",
							saved: true,
							sha256: row.sha256,
						}),
						url: row.url ?? "",
					}))
				: draft.files,
		})
	}
	const saving = queue.then(() =>
		act(() => api<{ id: string }>("POST", `/seller/variants/${target.id}/versions`, next)),
	)
	queue = saving
	return saving
}

function addHashes(target: SellerVariant, rows: { sha256: string; version: string }[], change: DraftChange = {}) {
	const draft = target.versions.find((v) => v.state === "draft")
	const latest = target.versions
		.filter((v) => v.state !== "draft")
		.map((v) => v.version)
		.sort(compareVersions)
		.at(-1)
	const guess = rows.map((r) => r.version).find((v) => isSemver(v) && (!latest || compareVersions(v, latest) > 0))
	const files = draft?.files ?? []
	return saveDraft(target, draft, {
		...(draft?.version || !guess ? {} : { version: guess }),
		...change,
		files: [
			...files,
			...rows.filter((r) => !files.some((f) => f.sha256 === r.sha256)).map((r) => ({ sha256: r.sha256 })),
		],
	})
}

const addVariant = (
	item: string | NewItem,
	variant: { name: string; slug?: string; packageId?: string; avatars?: string[] },
) =>
	act(async () => {
		const itemId = typeof item === "string" ? item : (await api<{ id: string }>("POST", "/seller/items", item)).id
		try {
			return await api<{ id: string }>("POST", `/seller/items/${itemId}/variants`, variant)
		} catch (error) {
			if (typeof item !== "string") await api("DELETE", `/seller/items/${itemId}`)
			throw error
		}
	})

async function addFiles(chosen: File[]) {
	const { state } = useSync()
	const { toast } = useNotice()
	const { takeCards, upload } = useIntake()
	const only = item.value?.variants.length === 1 ? item.value.variants[0] : undefined
	const target = variant.value ?? only
	if (!target || tab.value !== "items")
		return toast("追加先のバリエーションを選択してから、ファイルをドロップしてください。", true)
	const { all } = await upload(await takeCards(chosen))
	if (!all.length) return
	variantId.value = target.id
	await addHashes(
		target,
		all.map((f) => ({
			sha256: f.hash,
			version:
				state.value!.inbox.find((i) => i.hash === f.hash)?.suggestion.version ??
				f.inspection.vpm?.version ??
				guessName(f.name).version ??
				"",
		})),
	)
}

async function exportAll(ids?: string[]) {
	busy.value = true
	await queue
	const result = await act(() => api<ExportResult>("POST", "/seller/export", { ids }))
	busy.value = false
	if (result.ok) exported.value = result.value
}

function download(name: string, data: BlobPart) {
	saveFile(name, data)
	useNotice().toast(`「${name}」を、ダウンロードフォルダに保存しました。`)
}

async function archive(moved = false) {
	busy.value = true
	await queue
	const file = await act(() => api<Blob>("POST", "/seller/archive", { moved }))
	busy.value = false
	if (file.ok) download(moved ? "avatance-moved.zip" : "avatance-index.zip", file.value)
}

async function saveCard(id: string) {
	const { ok, value } = await act(() => api<{ name: string; data: string }>("POST", `/seller/variants/${id}/card`))
	if (ok)
		download(
			value.name,
			Uint8Array.from(atob(value.data), (c) => c.charCodeAt(0)),
		)
}

export const useSeller = () => ({
	data,
	tab,
	item,
	openItem,
	itemKeys,
	variantId,
	variant,
	variants,
	exported,
	busy,
	load,
	isFresh,
	act,
	confirmUrl,
	saveProfile,
	openShop,
	disconnect,
	publish,
	saveDraft,
	addVariant,
	addHashes,
	addFiles,
	exportAll,
	archive,
	saveCard,
	download,
})
