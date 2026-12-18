import { compareVersions, isPlainVersion, normalizeVersion } from "@avatance/shared"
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
const PRODUCT_FIELDS = ["folderId", "categoryId", "tags", "adult", "note"] as const
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const FORM_KEY: InjectionKey<ReturnType<typeof createReleaseForm>> = Symbol("release-form")

const toRow = (file: InboxFile | ReleaseFile): ReleaseRow => ({
	hash: file.hash,
	name: file.name,
	size: file.size,
	inspection: file.inspection,
	kind: "kind" in file ? file.kind : file.inspection.suggestedKind,
	entries: ("entries" in file && file.entries) || file.inspection.unityPackages.map((p) => p.path),
})

export function useReleaseForm() {
	const form = createReleaseForm()
	provide(FORM_KEY, form)
	return form
}

export const injectReleaseForm = () => inject(FORM_KEY)!

function createReleaseForm() {
	const { state, product, detectAvatars } = useSync()
	const { linkedAvatars, linkAvatars } = useProductActions()
	const { releaseRequest } = useRequests()
	const created = ref(false)
	const fresh = new Set<string>()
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
	const { fill, sourceOf, forget, anyFilled } = useAutofill<typeof form, Source>(form)
	const pick = (keys: readonly (typeof PRODUCT_FIELDS)[number][]) =>
		Object.fromEntries(keys.map((key) => [key, form[key]])) as ProductEdits
	const edits = () => pick(PRODUCT_FIELDS)
	const tagSource = computed(() => (form.productId ? product(form.productId)?.sourceTags : booth.value?.tags) ?? [])

	function useBooth(next: BoothSuggestion) {
		booth.value = next
		fill("shop", next.shop, SOURCE.booth)
		fill("url", next.url, SOURCE.booth)
		fill("categoryId", next.categoryId, SOURCE.booth)
		fill("adult", next.adult, SOURCE.booth)
	}
	function guessOwnAvatars() {
		if (!isAvatar(form.categoryId) || form.ownAvatars.length) return
		const found = detectAvatars.value([product(form.productId)?.name ?? form.name])
		if (found.length) fill("ownAvatars", found, SOURCE.guess)
	}
	function loadProduct(id: string) {
		const found = id ? product(id) : null
		if (id && !found) return
		const { folderId = null, categoryId = null, tags = [], adult = false, note = "" } = found ?? {}
		Object.assign(form, { folderId, categoryId, tags: [...tags], adult, note, image: null })
		form.ownAvatars = linkedAvatars(id)
		if (!found && booth.value) useBooth(booth.value)
		guessOwnAvatars()
	}
	watch(() => form.categoryId, guessOwnAvatars)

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
		if (!ready.value) return
		const untouched = !form.avatars.length || !!sourceOf("avatars")
		if (pkg?.avatars.length && untouched) fill("avatars", [...pkg.avatars], SOURCE.previous)
		else if (!pkg && sourceOf("avatars") === SOURCE.previous) forget("avatars")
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
		const existing = product(form.productId)
		const image = form.image
		const { id, productId } = await api<{ id: string; productId: string }>("POST", "/releases", {
			releaseId,
			...(existing
				? { productId: existing.id }
				: { product: newProduct(form.name, booth.value, { shop: form.shop, url: form.url, ...edits() }) }),
			packageName: form.packageName || MAIN_PACKAGE,
			avatars: takesAvatars(form.categoryId) ? form.avatars : (current.value?.avatars ?? []),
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
		if (!releaseId) {
			created.value = !existing
			form.productId = productId
			releaseRequest.value = { releaseId: id }
		}
		if (existing) {
			const changed = PRODUCT_FIELDS.filter((key) => !same(form[key], existing[key]))
			if (changed.length) await api("PATCH", `/products/${productId}`, pick(changed))
		}
		if (image) {
			await api("POST", `/products/${productId}/thumbnail`, { image })
			if (form.image === image) form.image = null
		}
		if (!same(form.ownAvatars, linkedAvatars(productId))) await linkAvatars(productId, form.ownAvatars)
		return id
	}

	return {
		form,
		created,
		fresh,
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
