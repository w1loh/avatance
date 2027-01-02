const MIN = 50
const MAX = 100
const STANDARD = 60
const KEY = "fieldOfView"
const HALF_FRAME = 12

const clamp = (value: number) => Math.min(MAX, Math.max(MIN, Math.round(value)))
const degrees = ref(clamp(Number(localStorage.getItem(KEY)) || STANDARD))
watch(degrees, (value) => localStorage.setItem(KEY, String(value)))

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
