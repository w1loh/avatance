import { avatarDetector, compareVersions, isPlainVersion, normalizeVersion } from "@avatance/shared"
import {
	type BoothSuggestion,
	FIRST_VERSION,
	type InboxFile,
	MAIN_PACKAGE,
	type Package,
	type Product,
	type Release,
	type ReleaseFile,
} from "~~/shared/types"
import type { ProductDetail, ReleaseRequest, ReleaseRow } from "~/types"

export const SOURCE = {
	booth: "BOOTH",
	file: "ファイル名",
	manifest: "package.json",
	previous: "前回と同じ",
	guess: "推定",
} as const
type Source = (typeof SOURCE)[keyof typeof SOURCE]
type Filled =
	| "name"
	| "shop"
	| "url"
	| "categoryId"
	| "ownAvatars"
	| "adult"
	| "packageName"
	| "avatars"
	| "label"
	| "version"
const PRODUCT_FIELDS = ["folderId", "categoryId", "tags", "adult", "note"] as const
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const toRow = (file: InboxFile | ReleaseFile): ReleaseRow => ({
	hash: file.hash,
	name: file.name,
	size: file.size,
	inspection: file.inspection,
	kind: "kind" in file ? file.kind : file.inspection.suggestedKind,
	entries: ("entries" in file && file.entries) || file.inspection.unityPackages.map((p) => p.path),
})

export function useReleaseForm() {
	const { state, product } = useSync()
	const { linkedAvatars, linkAvatars } = useProductActions()
	const { isAvatar } = useProductOptions()
	const { releaseRequest } = useRequests()
	const ready = ref(false)
	const versionTouched = ref(false)
	const packages = ref<Package[]>([])
	const form = reactive({
		productId: "",
		name: "",
		shop: "",
		url: "",
		folderId: null as string | null,
		categoryId: null as string | null,
		tags: [] as string[],
		adult: false,
		note: "",
		ownAvatars: [] as string[],
		image: null as string | null,
		packageName: MAIN_PACKAGE,
		avatars: [] as string[],
		label: "",
		version: "",
		deps: [] as { name: string; range: string }[],
		files: [] as ReleaseRow[],
	})
	const booth = ref<BoothSuggestion | null>(null)
	const filled = reactive<Partial<Record<Filled, { source: Source; value: string }>>>({})

	function fill<K extends Filled>(key: K, value: (typeof form)[K], source: Source) {
		form[key] = value
		filled[key] = { source, value: JSON.stringify(value) }
	}
	const sourceOf = (key: Filled): Source | undefined => {
		const entry = filled[key]
		return entry && entry.value === JSON.stringify(form[key]) ? entry.source : undefined
	}
	const anyFilled = computed(() => (Object.keys(filled) as Filled[]).some((key) => sourceOf(key)))
	const edits = () => Object.fromEntries(PRODUCT_FIELDS.map((key) => [key, form[key]])) as ProductEdits
	const tagSource = computed(() => (form.productId ? product(form.productId)?.sourceTags : booth.value?.tags) ?? [])

	function useBooth(next: BoothSuggestion) {
		booth.value = next
		fill("shop", next.shop, SOURCE.booth)
		fill("url", next.url, SOURCE.booth)
		fill("categoryId", next.categoryId, SOURCE.booth)
		fill("adult", next.adult, SOURCE.booth)
	}
	function loadProduct(id: string) {
		const found = id ? product(id) : null
		if (id && !found) return
		const { folderId = null, categoryId = null, tags = [], adult = false, note = "" } = found ?? {}
		Object.assign(form, { folderId, categoryId, tags: [...tags], adult, note, ownAvatars: linkedAvatars(id) })
		if (!found && booth.value) useBooth(booth.value)
	}
	watch(
		() => form.categoryId,
		(categoryId) => {
			if (!isAvatar(categoryId) || form.ownAvatars.length) return
			const found = avatarDetector(state.value!.avatars)([
				form.productId ? product(form.productId)!.name : form.name,
			])
			if (found.length) fill("ownAvatars", found, SOURCE.guess)
		},
	)

	const current = computed(() => packages.value.find((p) => p.name === form.packageName && !p.shared))
	const vpm = computed(() => form.files.find((f) => f.kind === "unity" && f.inspection.vpm)?.inspection.vpm)
	const published = computed(() => current.value?.releases.filter((r) => r.state === "finalized") ?? [])
	const duplicate = computed(() => published.value.some((r) => r.version === form.version))
	const newer = computed(() =>
		published.value.find((r) => !r.deletedAt && compareVersions(r.version, form.version) > 0),
	)
	const versionError = computed(() =>
		!form.version
			? "バージョンを入力してください。"
			: !vpm.value && !isPlainVersion(form.version)
				? "1.2.0 の形式で入力してください。"
				: duplicate.value
					? "このバージョンはすでに存在します。"
					: "",
	)

	watch(
		() => form.label,
		(label) => {
			if (versionTouched.value) return
			const next = normalizeVersion(label) ?? (form.productId || label ? "" : FIRST_VERSION)
			const source = sourceOf("label")
			if (source && next) fill("version", next, source)
			else form.version = next
		},
	)
	watch(vpm, (manifest) => {
		if (manifest) fill("version", manifest.version, SOURCE.manifest)
	})
	watch(
		() => form.productId,
		(id) => {
			loadProduct(id)
			if (ready.value) return loadPackages()
		},
	)
	watch(current, (pkg) => {
		if (pkg?.avatars.length && ready.value) fill("avatars", [...pkg.avatars], SOURCE.previous)
	})

	async function loadPackages() {
		const id = form.productId
		const next = id
			? (await api<ProductDetail>("GET", `/products/${id}`)).packages.filter((p) => !p.migratedTo)
			: []
		if (id === form.productId) packages.value = next
	}

	function addFile(hash: string) {
		const file = state.value!.inbox.find((f) => f.hash === hash)
		if (!file || form.files.some((row) => row.hash === hash)) return
		if (!form.files.length && !releaseRequest.value?.releaseId) {
			const guess = file.suggestion
			if (!form.productId && !form.name) {
				if (guess.productId) form.productId = guess.productId
				else fill("name", guess.name, guess.booth ? SOURCE.booth : SOURCE.file)
				if (!guess.productId && guess.booth) useBooth(guess.booth)
				if (guess.packageId) fill("packageName", guess.packageName, SOURCE.previous)
				else if (guess.packageName) form.packageName = guess.packageName
			}
			if (!form.avatars.length && guess.avatars.length)
				fill("avatars", [...guess.avatars], guess.packageId ? SOURCE.previous : SOURCE.guess)
			if (!form.label && !form.version) {
				const label = guess.label || guess.version
				if (label) fill("label", label, SOURCE.file)
				if (guess.version) fill("version", guess.version, file.inspection.vpm ? SOURCE.manifest : SOURCE.file)
				else form.version = form.productId ? "" : FIRST_VERSION
			}
		}
		form.files.push(toRow(file))
	}

	async function open(request: ReleaseRequest) {
		if (request.releaseId) {
			const { release, pkg, product } = await api<{ release: Release; pkg: Package; product: Product }>(
				"GET",
				`/releases/${request.releaseId}`,
			)
			form.productId = product.id
			versionTouched.value = true
			Object.assign(form, {
				packageName: pkg.name,
				avatars: pkg.avatars,
				label: release.label,
				version: release.version,
				files: release.files.map(toRow),
				deps: Object.entries(release.deps).map(([name, range]) => ({ name, range })),
			})
		} else if (request.productId) form.productId = request.productId
		else request.hashes?.forEach(addFile)
		await loadPackages()
		if (request.releaseId) return
		const guess = state.value!.inbox.find((f) => f.hash === request.hashes?.[0])?.suggestion.packageId
		const own = packages.value.filter((p) => !p.shared)
		const pkg = request.productId
			? own[0]
			: (packages.value.find((p) => p.id === guess) ?? own.find((p) => p.name === form.packageName))
		if (pkg) {
			fill("packageName", pkg.name, SOURCE.previous)
			if (pkg.avatars.length) fill("avatars", [...pkg.avatars], SOURCE.previous)
		}
	}

	async function save(): Promise<string> {
		const releaseId = releaseRequest.value!.releaseId
		const existing = form.productId && product(form.productId)
		if (existing) {
			const changed = PRODUCT_FIELDS.filter((key) => !same(form[key], existing[key]))
			if (changed.length)
				await api("PATCH", `/products/${form.productId}`, Object.fromEntries(changed.map((k) => [k, form[k]])))
		}
		const { id, productId } = await api<{ id: string; productId: string }>("POST", "/releases", {
			releaseId,
			...(form.productId
				? { productId: form.productId }
				: { product: newProduct(form.name, booth.value, { shop: form.shop, url: form.url, ...edits() }) }),
			packageName: form.packageName || MAIN_PACKAGE,
			avatars: form.avatars,
			label: form.label || form.version,
			version: form.version,
			deps: Object.fromEntries(
				form.deps.filter((d) => d.name.trim()).map((d) => [d.name.trim(), d.range.trim() || "*"]),
			),
			files: form.files.map((f) => ({
				hash: f.hash,
				kind: f.kind,
				entries: f.inspection.unityPackages.length > f.entries.length ? f.entries : null,
			})),
		})
		if (form.image) {
			await api("POST", `/products/${productId}/thumbnail`, { image: form.image })
			form.image = null
		}
		if (isAvatar(form.categoryId) && !same(form.ownAvatars, linkedAvatars(productId)))
			await linkAvatars(productId, form.ownAvatars)
		if (!releaseId) {
			form.productId = productId
			releaseRequest.value = { releaseId: id }
		}
		return id
	}

	return {
		form,
		booth,
		tagSource,
		anyFilled,
		ready,
		packages,
		versionTouched,
		vpm,
		newer,
		versionError,
		sourceOf,
		addFile,
		open,
		save,
	}
}
