export function useAutofill<T extends object, S extends string>(form: T) {
	const filled = reactive({}) as Partial<Record<keyof T, { source: S; value: string }>>

	function fill<K extends keyof T>(key: K, value: T[K], source: S) {
		form[key] = value
		filled[key] = { source, value: JSON.stringify(value) }
	}
	function sourceOf(key: keyof T): S | undefined {
		const entry = filled[key]
		return entry && entry.value === JSON.stringify(form[key]) ? entry.source : undefined
	}
	const forget = (key: keyof T) => delete filled[key]
	const anyFilled = computed(() => (Object.keys(filled) as (keyof T)[]).some((key) => sourceOf(key)))

	return { fill, sourceOf, forget, anyFilled }
}
