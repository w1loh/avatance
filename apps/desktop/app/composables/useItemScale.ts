const MIN = 50
const MAX = 200
const STEP = 10

const clamp = (value: number) => Math.min(MAX, Math.max(MIN, Math.round(value / STEP) * STEP))
const scale = ref(clamp(Number(localStorage.getItem("itemScale")) || 100))
watch(scale, (value) => localStorage.setItem("itemScale", String(value)))

function zoom(event: WheelEvent) {
	if (!event.ctrlKey || !event.deltaY) return
	event.preventDefault()
	scale.value = clamp(scale.value - Math.sign(event.deltaY) * STEP)
}

export const useItemScale = () => ({ scale, zoom, MIN, MAX, STEP, reset: () => (scale.value = 100) })
