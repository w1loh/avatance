import type { ProductDetail } from "~/types"
import type { InstallableRelease, UnitySource } from "~/utils/releases"

export interface InstallGroup {
	id: string
	name: string
	releases: InstallableRelease[]
	releaseId: string
	loaded: boolean
}

const cache = new WeakMap<InstallableRelease, UnitySource[]>()
export function releaseSources(release: InstallableRelease | undefined): UnitySource[] {
	if (!release) return []
	let found = cache.get(release)
	if (!found) cache.set(release, (found = unitySources(release.files)))
	return found
}
export const releaseOf = (g: InstallGroup) => g.releases.find((r) => r.id === g.releaseId)
export const sourceKey = (g: InstallGroup, s: UnitySource) => `${g.id}:${s.value}`

export function useInstallSelection() {
	const { state, product } = useSync()
	const { tryRead } = useNotice()
	const rows = ref<InstallGroup[]>([])
	const off = shallowRef(new Set<string>())

	const installable = computed(() => {
		const taken = new Set(rows.value.map((g) => g.id))
		const indexed = new Set(
			state.value!.indexes.filter((i) => i.releases.some((r) => r.ready && !r.blocked)).map((i) => i.productId),
		)
		return state
			.value!.products.filter(
				(p) => !p.pending && !p.deletedAt && !taken.has(p.id) && (p.latestLabel !== null || indexed.has(p.id)),
			)
			.map((p) => ({ label: p.name, value: p.id, description: p.shop || undefined }))
	})
	const chosen = computed(() =>
		rows.value.flatMap((g) => {
			const release = releaseOf(g)
			return releaseSources(release)
				.filter((s) => !off.value.has(sourceKey(g, s)))
				.map((source) => ({ group: g, release: release!, source }))
		}),
	)
	const pairs = computed(() => chosen.value.map(({ source }) => ({ hash: source.hash, path: source.entry })))
	const pairsKey = computed(() => pairs.value.map((p) => `${p.hash}/${p.path}`).join("\n"))
	const names = computed(() => [...new Set(chosen.value.map(({ group }) => group.name))])
	const summary = computed(() =>
		rows.value
			.filter((g) => chosen.value.some((c) => c.group === g))
			.map((g) => `${g.name} ${releaseOf(g)?.label ?? ""}`)
			.join("、"),
	)

	function toggle(g: InstallGroup, sources: UnitySource[], value: boolean | "indeterminate") {
		const next = new Set(off.value)
		for (const s of sources) {
			if (value === true) next.delete(sourceKey(g, s))
			else next.add(sourceKey(g, s))
		}
		off.value = next
	}
	async function addProduct(id: string, releaseId?: string, entries: string[] = []) {
		rows.value = [...rows.value, { id, name: product(id)?.name ?? "", releases: [], releaseId: "", loaded: false }]
		const detail = await tryRead(() => api<ProductDetail>("GET", `/products/${id}`))
		const live = rows.value.find((g) => g.id === id)
		if (!live) return
		const releases = detail.ok ? installableReleases(detail.value) : []
		Object.assign(live, {
			name: live.name || detail.value?.product.name || "",
			releases,
			releaseId: (releases.find((r) => r.id === releaseId) ?? releases[0])?.id ?? "",
			loaded: true,
		})
		if (!entries.length) return
		const leaf = (s: UnitySource) => s.label.replace(/\.unitypackage$/i, "")
		toggle(
			live,
			releaseSources(releaseOf(live)).filter((s) => !entries.includes(leaf(s))),
			false,
		)
	}
	function removeProduct(id: string) {
		rows.value = rows.value.filter((g) => g.id !== id)
	}
	function setRelease(g: InstallGroup, releaseId: string) {
		g.releaseId = releaseId
	}

	return {
		rows,
		off,
		installable,
		chosen,
		pairs,
		pairsKey,
		names,
		summary,
		toggle,
		addProduct,
		removeProduct,
		setRelease,
	}
}
