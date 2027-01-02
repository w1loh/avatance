const MIN = 50
const MAX = 100
const STANDARD = 60
const HALF_FRAME = 12

const degrees = useSavedNumber("fieldOfView", { min: MIN, max: MAX, step: 1, initial: STANDARD })

const radians = computed(() => (degrees.value * Math.PI) / 180)
const millimeters = computed(() => Math.round(HALF_FRAME / Math.tan(radians.value / 2)))
const isStandard = computed(() => degrees.value === STANDARD)

export const useLens = () => ({
	degrees,
	radians,
	millimeters,
	isStandard,
	MIN,
	MAX,
	STANDARD,
	reset: () => (degrees.value = STANDARD),
})
