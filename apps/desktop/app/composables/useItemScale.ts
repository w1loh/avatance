const MIN = 50
const MAX = 200
const STEP = 10
const STANDARD = 100

const scale = useSavedNumber("itemScale", { min: MIN, max: MAX, step: STEP, initial: STANDARD })

function zoom(event: WheelEvent) {
	if (!event.ctrlKey || !event.deltaY) return
	event.preventDefault()
	scale.value -= Math.sign(event.deltaY) * STEP
}

export const useItemScale = () => ({ scale, zoom, MIN, MAX, STEP, reset: () => (scale.value = STANDARD) })
