import type { CreditExtra } from "~~/shared/types"

const DELAY = 400

export interface CreditEntry extends CreditExtra {
	id: number
}

export function useCreditExtras(projectId: string) {
	const { tryRead } = useNotice()
	const entries = ref<CreditEntry[]>([])
	const extras = computed(() =>
		entries.value
			.map(({ name, by, url }): CreditExtra => ({ name: name.trim(), by: by.trim(), url: url.trim() }))
			.filter((e) => e.name || e.by || e.url),
	)
	let ids = 0
	let stored = "[]"
	let timer: ReturnType<typeof setTimeout> | undefined
	let saving: Promise<unknown> = Promise.resolve()

	function load(list: CreditExtra[]) {
		entries.value = list.map((extra) => ({ ...extra, id: ++ids }))
		stored = JSON.stringify(extras.value)
	}
	function save() {
		clearTimeout(timer)
		const list = extras.value
		const text = JSON.stringify(list)
		if (text === stored) return
		stored = text
		saving = saving.then(async () => {
			const result = await tryRead(() => api("PATCH", `/projects/${projectId}`, { extras: list }))
			if (!result.ok && stored === text) stored = ""
		})
	}
	const add = () => entries.value.push({ id: ++ids, name: "", by: "", url: "" })
	const remove = (id: number) => {
		entries.value = entries.value.filter((e) => e.id !== id)
	}
	watch(extras, () => {
		clearTimeout(timer)
		timer = setTimeout(save, DELAY)
	})
	onBeforeUnmount(save)

	return { entries, extras, load, add, remove }
}
