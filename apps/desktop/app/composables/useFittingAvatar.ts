import type { Garment } from "./useFitting"

const avatarId = ref("")
let wornBy = ""
const garments = ref<Garment[]>([])

export function useFittingAvatar() {
	const { state, product } = useSync()
	const avatars = computed(() =>
		state.value!.avatars.flatMap(({ id, name, productId }) => {
			const own = product(productId)
			return own && !own.deletedAt && !own.hidden ? [{ id, name, product: own }] : []
		}),
	)
	function choose(id: string) {
		if (id && id !== wornBy) {
			garments.value = []
			wornBy = id
		}
		avatarId.value = id
	}
	return { avatars, avatarId, garments, choose }
}
