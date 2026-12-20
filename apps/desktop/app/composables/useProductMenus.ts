export function useProductMenus(ids: () => string[]) {
	const { state } = useSync()
	const { organize } = useProductActions()
	const { create, add, latest } = useSets()
	const naming = ref(false)
	const bulk = (change: Record<string, unknown>, done: string) => organize(ids(), change, done)

	const sets = computed(() => [
		...state.value!.sets.map((s) => ({
			label: s.name,
			icon: "i-lucide-layers",
			onSelect: () => {
				void add(s.id, s.name, latest(ids()))
			},
		})),
		{
			label: "新しいセット",
			icon: "i-lucide-plus",
			onSelect: () => {
				naming.value = true
			},
		},
	])
	const links = [
		{
			label: "Packages 導入を有効化",
			description: "VCC・ALCOM に VPM で連携します。外部への公開はありません。",
			icon: "i-lucide-link",
			onSelect: () => {
				void bulk({ published: true }, "Packages 導入を有効にしました。")
			},
		},
		{
			label: "Packages 導入を無効化",
			description: "VCC・ALCOM のパッケージ一覧から除外します。プロジェクトに導入済みのものは維持されます。",
			icon: "i-lucide-unlink",
			onSelect: () => {
				void bulk({ published: false }, "Packages 導入を無効にしました。")
			},
		},
	]
	const moves = computed(() =>
		[
			{ label: "フォルダなし", id: null, icon: "circle-dashed" },
			...state.value!.folders.map((f) => ({ label: f.name, id: f.id, icon: f.icon })),
		].map(({ label, id, icon }) => ({
			label,
			icon: `i-lucide-${icon}`,
			onSelect: () => {
				void bulk({ folderId: id }, "移動しました。")
			},
		})),
	)
	const kinds = computed(() =>
		[...state.value!.categories, { id: null, name: "未設定" }].map(({ id, name }) => ({
			label: name,
			icon: id ? categoryIcon(id) : "i-lucide-circle-dashed",
			onSelect: () => {
				void bulk({ categoryId: id }, "種類を変更しました。")
			},
		})),
	)
	async function createSet(name: string) {
		if (await create(name, latest(ids()), false)) naming.value = false
	}

	return { sets, links, moves, kinds, naming, createSet }
}
