import type { Fitting, FittingPrefab } from "~~/shared/types"
import { newEdits } from "~/utils/clip"
import { SAMPLE } from "~/utils/mannequin"
import { prefabRequest, samePrefab } from "~/utils/prefab-request"
import type { ModelStage } from "./useModelStage"

const NO_AVATAR = ""
const LEAD = "actor"
const chosen = ref(NO_AVATAR)
const picked = new Map<string, FittingPrefab>()

export function useMotionActor(stage: ModelStage) {
	const { avatars } = useOutfit()
	const mannequin = useMannequin(stage)
	const worn = useWornModels(stage)
	const failed = ref("")
	let left = false
	const prefabs = shallowRef<FittingPrefab[]>([])
	const prefab = shallowRef<FittingPrefab | null>(null)
	const items = computed(() => [
		{ label: `${SAMPLE.name}（見本）`, value: NO_AVATAR },
		...avatars.value.map(({ id, name }) => ({ label: name, value: id })),
	])
	const loading = computed(() => worn.loadings.get(LEAD))
	const problem = computed(() => failed.value || mannequin.problem.value || loading.value?.problem.value)
	const progress = computed(() => loading.value?.progress.value)
	const notice = computed(() => loading.value?.coloring.value)
	const label = computed(() => loading.value?.label.value ?? "モデルを読み込んでいます")

	function wear(next: FittingPrefab) {
		prefab.value = next
		worn.put(LEAD, { request: prefabRequest(next), leads: true, edits: newEdits() })
	}
	function pick(next: FittingPrefab) {
		picked.set(chosen.value, next)
		wear(next)
	}
	async function show(id: string) {
		failed.value = ""
		prefabs.value = []
		prefab.value = null
		mannequin.remove()
		worn.remove(LEAD)
		if (id === NO_AVATAR) return mannequin.load()
		try {
			const { avatar } = await api<Fitting>("GET", `/fitting/${id}`)
			if (left || chosen.value !== id) return
			if (!avatar?.prefabs.length) throw new ApiError("このアバターの商品には、表示できる prefab がありません。")
			const last = picked.get(id)
			prefabs.value = avatar.prefabs
			wear((last && avatar.prefabs.find((p) => samePrefab(p, last))) ?? avatar.prefabs[0]!)
		} catch (error) {
			if (chosen.value === id) failed.value = (error as Error).message
		}
	}
	onMounted(() => {
		if (!items.value.some(({ value }) => value === chosen.value)) chosen.value = NO_AVATAR
		void show(chosen.value)
	})
	watch(chosen, show)
	onBeforeUnmount(() => {
		left = true
	})

	return { items, chosen, prefabs, prefab, pick, problem, progress, notice, label }
}
