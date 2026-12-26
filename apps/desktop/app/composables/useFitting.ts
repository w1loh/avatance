import type { Fitting, FittingItem, FittingPrefab } from "~~/shared/types"
import type { Edits } from "~/utils/clip"
import type { ModelLoading } from "./useModelLoader"
import type { Figure } from "./useModelMotion"
import type { ModelStage } from "./useModelStage"

export interface Garment extends FittingItem {
	prefab: FittingPrefab
	edits: Edits
}

export const MAX_WORN = 8
const avatarId = ref<string | null>(null)
const garments = ref<Garment[]>([])

const samePrefab = (a: FittingPrefab, b: FittingPrefab) =>
	a.hash === b.hash && a.package === b.package && a.path === b.path
const garmentOf = ({ productId, prefabs }: FittingItem): Garment => ({
	productId,
	prefabs,
	prefab: prefabs[0]!,
	edits: { shown: {}, weights: {} },
})

export function useFitting(stage: ModelStage) {
	const { state, product } = useSync()
	const { toast } = useNotice()
	const open = useModelLoader(stage)
	const room = shallowRef<Fitting | null>(null)
	const loadings = shallowReactive(new Map<string, ModelLoading>())
	const figures = shallowReactive(new Map<string, Figure>())
	const tickets = new Map<string, symbol>()
	let queue: Promise<void> = Promise.resolve()

	const avatars = computed(() =>
		state.value!.avatars.filter(({ productId }) => {
			const own = product(productId)
			return own && !own.deletedAt && !own.hidden
		}),
	)
	const leadId = computed(() => room.value?.avatar?.productId)
	const outfits = computed(() => garments.value.filter((g) => g.productId !== leadId.value))
	const isWorn = (id: string) => garments.value.some((g) => g.productId === id)

	function takeOff(id: string) {
		const figure = figures.get(id)
		if (figure) stage.remove(figure)
		figures.delete(id)
	}
	async function load(garment: Garment, ticket: symbol) {
		const id = garment.productId
		if (tickets.get(id) !== ticket) return
		const { hash, package: pack, path } = garment.prefab
		const loading = open(
			{ base: `/api/files/${hash}`, path, pack, prefab: true },
			{
				leads: id === leadId.value,
				edits: garment.edits,
				placed(figure) {
					takeOff(id)
					figures.set(id, figure)
				},
			},
		)
		loadings.set(id, loading)
		await loading.done
		if (loading.problem.value && tickets.get(id) === ticket) takeOff(id)
	}
	function request(garment: Garment) {
		const ticket = Symbol()
		loadings.get(garment.productId)?.stop()
		loadings.delete(garment.productId)
		tickets.set(garment.productId, ticket)
		queue = queue.then(() => load(garment, ticket))
	}
	function clear(id: string) {
		tickets.delete(id)
		loadings.get(id)?.stop()
		loadings.delete(id)
		takeOff(id)
	}

	function toggle(item: FittingItem) {
		if (isWorn(item.productId)) return remove(item.productId)
		if (outfits.value.length >= MAX_WORN) return toast(`重ねられるのは${MAX_WORN}点までです。`, true)
		garments.value.push(garmentOf(item))
		request(garments.value.at(-1)!)
	}
	function remove(id: string) {
		clear(id)
		garments.value = garments.value.filter((g) => g.productId !== id)
	}
	function change(garment: Garment, prefab: FittingPrefab) {
		garment.prefab = prefab
		request(garment)
	}
	function edit({ productId, edits }: Garment, change: (edits: Edits) => void) {
		change(edits)
		const figure = figures.get(productId)
		if (figure) stage.dress(figure)
	}

	function reconcile({ avatar, items }: Fitting) {
		const known = new Map(garments.value.map((g) => [g.productId, g]))
		const byId = new Map(items.map((item) => [item.productId, item]))
		const offered = [avatar, ...[...known.keys()].map((id) => byId.get(id))].filter((item) => !!item)
		const kept = new Set(offered.map((item) => item.productId))
		for (const id of known.keys()) if (!kept.has(id)) clear(id)
		garments.value = offered.map((item) => {
			const old = known.get(item.productId)
			const prefab = old && item.prefabs.find((p) => samePrefab(p, old.prefab))
			return prefab ? { ...old, ...item, prefab } : garmentOf(item)
		})
		for (const garment of garments.value) {
			const old = known.get(garment.productId)
			if (!old || !tickets.has(garment.productId) || !samePrefab(old.prefab, garment.prefab)) request(garment)
		}
	}
	async function refresh() {
		const id = avatarId.value
		if (!id) return
		try {
			const next = await api<Fitting>("GET", `/fitting/${id}`)
			if (id !== avatarId.value) return
			room.value = next
			reconcile(next)
		} catch (error) {
			toast((error as Error).message, true)
		}
	}
	function choose(id: string) {
		for (const { productId } of garments.value) clear(productId)
		garments.value = []
		room.value = null
		avatarId.value = id
	}

	watch(
		avatars,
		(list) => {
			if (!list.some((a) => a.id === avatarId.value) && (list.length || avatarId.value)) choose(list[0]?.id ?? "")
		},
		{ immediate: true },
	)
	watch([avatarId, revisionOf(["library", "indexes"])], refresh, { immediate: true })
	onBeforeUnmount(() => tickets.clear())

	return {
		avatars,
		avatarId,
		room,
		garments,
		leadId,
		loadings,
		figures,
		isWorn,
		choose,
		toggle,
		remove,
		change,
		edit,
	}
}

export type FittingRoom = ReturnType<typeof useFitting>
