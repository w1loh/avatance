import type { Fitting } from "~~/shared/types"
import { newEdits } from "~/utils/clip"

const SAMPLE = ""
const LEAD = "actor"
const chosen = ref(SAMPLE)

export function useMotionActor(stage: ReturnType<typeof useModelStage>) {
	const { avatars } = useOutfit()
	const mannequin = useMannequin(stage)
	const worn = useWornModels(stage)
	const failed = ref("")
	const items = computed(() => [
		{ label: "茜犬（見本）", value: SAMPLE },
		...avatars.value.map(({ id, name }) => ({ label: name, value: id })),
	])
	const loading = computed(() => worn.loadings.get(LEAD))
	const problem = computed(() => failed.value || mannequin.problem.value || loading.value?.problem.value)
	const progress = computed(() => loading.value?.progress.value)
	const notice = computed(() => loading.value?.coloring.value)
	const label = computed(() => loading.value?.label.value ?? "モデルを読み込んでいます")

	async function show(id: string) {
		failed.value = ""
		mannequin.remove()
		worn.remove(LEAD)
		if (id === SAMPLE) return mannequin.load()
		try {
			const { avatar } = await api<Fitting>("GET", `/fitting/${id}`)
			if (chosen.value !== id) return
			const prefab = avatar?.prefabs[0]
			if (!prefab) throw new ApiError("このアバターの商品には、表示できる prefab がありません。")
			const { hash, package: pack, path } = prefab
			worn.put(LEAD, {
				request: { base: `/api/files/${hash}`, path, pack, prefab: true },
				leads: true,
				edits: newEdits(),
			})
		} catch (error) {
			if (chosen.value === id) failed.value = (error as Error).message
		}
	}
	onMounted(() => {
		if (!items.value.some(({ value }) => value === chosen.value)) chosen.value = SAMPLE
		void show(chosen.value)
	})
	watch(chosen, show)

	return { items, chosen, problem, progress, notice, label }
}
