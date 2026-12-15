import { compareVersions, isPlainVersion, normalizeVersion } from "@avatance/shared"
import {
	FIRST_VERSION,
	type InboxFile,
	MAIN_PACKAGE,
	type Package,
	type Product,
	type Release,
	type ReleaseFile,
} from "~~/shared/types"
import type { ProductDetail, ReleaseRequest, ReleaseRow } from "~/types"

const toRow = (file: InboxFile | ReleaseFile): ReleaseRow => ({
	hash: file.hash,
	name: file.name,
	size: file.size,
	inspection: file.inspection,
	kind: "kind" in file ? file.kind : file.inspection.suggestedKind,
	entries: ("entries" in file && file.entries) || file.inspection.unityPackages.map((p) => p.path),
})

export function useReleaseForm() {
	const { state } = useSync()
	const { releaseRequest } = useRequests()
	const ready = ref(false)
	const versionTouched = ref(false)
	const packages = ref<Package[]>([])
	const form = reactive({
		productId: "",
		name: "",
		shop: "",
		url: "",
		packageName: MAIN_PACKAGE,
		avatars: [] as string[],
		label: "",
		version: "",
		deps: [] as { name: string; range: string }[],
		files: [] as ReleaseRow[],
	})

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
			if (!versionTouched.value)
				form.version = normalizeVersion(label) ?? (form.productId || label ? "" : FIRST_VERSION)
		},
	)
	watch(vpm, (manifest) => {
		if (manifest) form.version = manifest.version
	})
	watch(
		() => form.productId,
		() => {
			if (ready.value) return loadPackages()
		},
	)
	watch(current, (pkg) => {
		if (pkg?.avatars.length && ready.value) form.avatars = [...pkg.avatars]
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
				else form.name = guess.name
				if (guess.packageName) form.packageName = guess.packageName
			}
			if (!form.avatars.length) form.avatars = [...guess.avatars]
			if (!form.label && !form.version) {
				form.label = guess.label || guess.version
				form.version = guess.version || (form.productId ? "" : FIRST_VERSION)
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
		if (pkg)
			Object.assign(form, {
				packageName: pkg.name,
				avatars: pkg.avatars.length ? [...pkg.avatars] : form.avatars,
			})
	}

	async function save(): Promise<string> {
		const releaseId = releaseRequest.value!.releaseId
		const { id, productId } = await api<{ id: string; productId: string }>("POST", "/releases", {
			releaseId,
			...(form.productId
				? { productId: form.productId }
				: { product: { name: form.name, shop: form.shop, url: form.url } }),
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
		if (!releaseId) {
			form.productId = productId
			releaseRequest.value = { releaseId: id }
		}
		return id
	}

	return { form, ready, packages, versionTouched, vpm, newer, versionError, addFile, open, save }
}
