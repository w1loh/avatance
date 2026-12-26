import type { FittingItem, FittingPrefab } from "~~/shared/types"
import type { Edits } from "~/utils/clip"

export interface Garment extends FittingItem {
	prefab: FittingPrefab
	edits: Edits
}

const { state, product } = useSync()
const avatarId = ref("")
const garments = ref<Garment[]>([])
let wornBy = ""

const avatars = computed(
	() =>
		state.value?.avatars.flatMap(({ id, name, productId }) => {
			const own = product(productId)
			return own && !own.deletedAt && !own.hidden ? [{ id, name, product: own }] : []
		}) ?? [],
)

function choose(id: string) {
	if (id && id !== wornBy) {
		garments.value = []
		wornBy = id
	}
	avatarId.value = id
}

export const useOutfit = () => ({ avatars, avatarId, garments, choose })
