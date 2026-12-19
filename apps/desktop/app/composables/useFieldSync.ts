export function useFieldSync<T extends Record<string, string>>(form: T, source: () => Partial<T> | null | undefined) {
	for (const key of Object.keys(form) as (keyof T)[])
		watch(
			() => source()?.[key],
			(value) => (form[key] = (value ?? "") as T[keyof T]),
			{ immediate: true },
		)
}
