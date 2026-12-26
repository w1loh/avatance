import type { Fitting, FittingItem, FittingPrefab } from "~~/shared/types"
import { newEdits, type Edits } from "~/utils/clip"
import type { ModelStage } from "./useModelStage"

export interface Garment extends FittingItem {
	prefab: FittingPrefab
	edits: Edits
}

const MAX_WORN = 8
const avatarId = ref("")
const garments = ref<Garment[]>([])

const samePrefab = (a: FittingPrefab, b: FittingPrefab) =>
	a.hash === b.hash && a.package === b.package && a.path === b.path
const garmentOf = (item: FittingItem): Garment => ({ ...item, prefab: item.prefabs[0]!, edits: newEdits() })

function renew(garment: Garment | undefined, item: FittingItem): Garment {
	const prefab = garment && item.prefabs.find((p) => samePrefab(p, garment.prefab))
	return prefab ? { ...garment, ...item, prefab } : garmentOf(item)
}

export function useFitting(stage: ModelStage) {
	const { state, product } = useSync()
	const { toast } = useNotice()
	const models = useWornModels(stage)
	const room = shallowRef<Fitting | null>(null)
	const problem = ref("")
	let left = false

	const avatars = computed(() =>
		state.value!.avatars.filter(({ productId }) => {
			const own = product(productId)
			return own && !own.deletedAt && !own.hidden
		}),
	)
	const leadId = computed(() => room.value?.avatar?.productId)
	const worn = computed(() => new Set(garments.value.map((g) => g.productId)))

	function show({ productId, prefab: { hash, package: pack, path }, edits }: Garment) {
		models.put(productId, {
			request: { base: `/api/files/${hash}`, path, pack, prefab: true },
			leads: productId === leadId.value,
			edits,
		})
	}
	function remove(id: string) {
		models.remove(id)
		garments.value = garments.value.filter((g) => g.productId !== id)
	}
	function toggle(item: FittingItem) {
		if (worn.value.has(item.productId)) return remove(item.productId)
		if (garments.value.filter((g) => g.productId !== leadId.value).length >= MAX_WORN)
			return toast(`重ねられるのは${MAX_WORN}点までです。`, true)
		garments.value.push(garmentOf(item))
		show(garments.value.at(-1)!)
	}
	function change(garment: Garment, prefab: FittingPrefab) {
		garment.prefab = prefab
		show(garment)
	}
	function edit({ productId, edits }: Garment, run: (edits: Edits) => void) {
		run(edits)
		models.dress(productId)
	}

	function reconcile({ avatar, items }: Fitting) {
		const old = new Map(garments.value.map((g) => [g.productId, g]))
		const offered = new Map(items.map((item) => [item.productId, item]))
		if (avatar) offered.set(avatar.productId, avatar)
		const order = new Set([...(avatar ? [avatar.productId] : []), ...old.keys()])
		for (const id of order) if (!offered.has(id)) models.remove(id)
		garments.value = [...order].flatMap((id) => {
			const item = offered.get(id)
			return item ? [renew(old.get(id), item)] : []
		})
		for (const garment of garments.value) {
			const before = old.get(garment.productId)
			if (!before || !models.has(garment.productId) || !samePrefab(before.prefab, garment.prefab)) show(garment)
		}
	}
	async function refresh() {
		const id = avatarId.value
		if (!id) return
		problem.value = ""
		try {
			const next = await api<Fitting>("GET", `/fitting/${id}`)
			if (left || id !== avatarId.value) return
			room.value = next
			reconcile(next)
		} catch (error) {
			if (id === avatarId.value) problem.value = (error as Error).message
		}
	}
	function choose(id: string) {
		for (const { productId } of garments.value) models.remove(productId)
		garments.value = []
		room.value = null
		avatarId.value = id
	}

	watch(
		avatars,
		(list) => {
			if (!list.some((a) => a.id === avatarId.value)) choose(list[0]?.id ?? "")
		},
		{ immediate: true },
	)
	watch([avatarId, revisionOf(["library", "indexes"])], refresh, { immediate: true })
	onBeforeUnmount(() => {
		left = true
	})

	const { loadings, figures } = models
	return {
		avatars,
		avatarId,
		room,
		problem,
		garments,
		worn,
		leadId,
		loadings,
		figures,
		choose,
		toggle,
		remove,
		change,
		edit,
	}
}

export type FittingRoom = ReturnType<typeof useFitting>
