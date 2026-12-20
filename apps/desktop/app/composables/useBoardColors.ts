const KEY = "creditColors"

const read = (): BoardColors => {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? "null")
		if (isBoardColors(saved)) return { back: saved.back, text: saved.text }
	} catch {}
	return { ...BOARD_PRESETS[0]!.colors }
}

const colors = ref(read())
watch(colors, (value) => localStorage.setItem(KEY, JSON.stringify(value)))

export const useBoardColors = () => colors
