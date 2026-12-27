<script setup lang="ts">
import type { BoardLayout } from "~~/shared/types"
import type { Figure } from "~/composables/useModelMotion"

const CLOSENESS = 1.5
const props = defineProps<{ title: string; rows: CreditRow[] }>()
const colors = useBoardColors()
const stage = useModelStage()
const measure = newMeasure()
const layout = shallowRef<BoardLayout | null>(null)
const scroll = ref(0)
const problem = ref("")
let figure: Figure | null = null
let logo: HTMLImageElement
let paint: ReturnType<typeof newPainter>
let turn = 0
let frame = 0

const arrange = () => layoutBoard(props.title, props.rows, colors.value, measure)

async function refresh() {
	const mine = ++turn
	try {
		logo ??= await loadMark()
		await loadGlyphs(boardText(props.title, props.rows))
		if (mine !== turn) return
		const next = arrange()
		if (!figure) {
			paint = newPainter(next, measure, logo)
			figure = stage.add({ model: boardModel(next), actors: [], clips: [] }, false, CLOSENESS)
		}
		figure.layer.setLooks(boardLooks(next))
		layout.value = next
		draw()
	} catch (error) {
		problem.value = (error as Error).message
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
		await refresh()
		return buildBoard(arrange(), logo)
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
	:deep(.model) {
		height: 420px;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: 2px;
	}
}
</style>
