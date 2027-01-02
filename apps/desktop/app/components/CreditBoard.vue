<script setup lang="ts">
import type { BoardLayout } from "~~/shared/board"
import type { Figure } from "~/composables/useModelMotion"

const FRONT = { yaw: 0, pitch: 0.12, closeness: 1.5 }
const props = defineProps<{ title: string; rows: CreditRow[] }>()
const colors = useBoardColors()
const stage = useModelStage()
const measure = newMeasure()
const layout = shallowRef<BoardLayout | null>(null)
const scroll = ref(0)
const problem = ref("")
let figure: Figure | null = null
let logo: Promise<HTMLImageElement> | undefined
let paint: ReturnType<typeof newPainter>
let turn = 0
let frame = 0

async function arrange() {
	const { title, rows } = props
	const chosen = colors.value
	logo ??= loadMark().catch((error) => {
		logo = undefined
		throw error
	})
	const [mark] = await Promise.all([logo, loadGlyphs(boardText(title, rows))])
	return { mark, layout: layoutBoard(title, rows, chosen, measure) }
}
async function refresh() {
	const mine = ++turn
	try {
		const { mark, layout: next } = await arrange()
		if (mine !== turn) return
		if (!figure) {
			paint = newPainter(next, measure, mark)
			figure = stage.add({ model: boardModel(next), actors: [], clips: [] }, false, FRONT)
		}
		figure.layer.setLooks(boardLooks(next))
		layout.value = next
		problem.value = ""
		draw()
	} catch (error) {
		if (mine === turn) problem.value = (error as Error).message
	}
}
function draw() {
	frame ||= requestAnimationFrame(() => {
		frame = 0
		if (!layout.value || !figure) return
		figure.layer.setTexture(FACE.texture, paint(layout.value, scroll.value))
		stage.paint()
	})
}
watch(scroll, draw)
watch([() => props.title, () => props.rows, colors], refresh)
onMounted(() => {
	stage.projection.value = "persp"
	void refresh()
})
onBeforeUnmount(() => {
	turn++
	cancelAnimationFrame(frame)
})

defineExpose({
	build: async () => {
		const { mark, layout } = await arrange()
		return buildBoard(layout, mark)
	},
})
</script>

<template>
	<div class="credit-board">
		<ModelStage
			:stage="stage"
			name="クレジットボード"
			label="クレジットボードを作成しています"
			:problem="problem"
		/>
		<FieldRow v-if="layout && scrollable(layout)" label="スクロール"
			><USlider v-model="scroll" :min="0" :max="1" :step="0.002" size="sm" aria-label="一覧のスクロール位置"
		/></FieldRow>
	</div>
</template>

<style scoped>
.credit-board {
	display: grid;
	gap: 8px;
}
.credit-board > .model {
	background: var(--chrome);
	height: max(420px, 50vh);
	overflow: hidden;
	border: 1px solid var(--line);
	border-radius: 2px;
}
</style>
