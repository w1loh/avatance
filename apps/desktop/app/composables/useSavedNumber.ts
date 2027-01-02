interface Range {
	min: number
	max: number
	step: number
	initial: number
}

export function useSavedNumber(key: string, { min, max, step, initial }: Range) {
	const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value / step) * step))
	const saved = ref(clamp(Number(localStorage.getItem(key)) || initial))
	watch(saved, (value) => localStorage.setItem(key, String(value)))
	return computed({ get: () => saved.value, set: (value) => (saved.value = clamp(value)) })
}
