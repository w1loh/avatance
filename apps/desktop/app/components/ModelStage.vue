<script setup lang="ts">
import type { ModelStage } from "~/composables/useModelStage"

const props = defineProps<{ stage: ModelStage; name: string }>()
const { ready, camera, mode, projection, orbit, motion } = props.stage
const canvas = useTemplateRef("canvas")
const PROJECTIONS = [
	["iso", "平行投影"],
	["persp", "透視投影"],
] as const
onMounted(() => props.stage.mount(canvas.value!))
</script>

<template>
	<div class="model">
		<canvas
			ref="canvas"
			:tabindex="ready ? 0 : -1"
			role="img"
			:aria-label="`${name} の形状。ドラッグか矢印キーで回転、Shift を押しながらで移動、ホイールで拡大縮小、ダブルクリックか Home キーで元に戻します`"
			@pointerdown="orbit.down"
			@pointermove="orbit.move"
			@pointerup="orbit.up"
			@pointercancel="orbit.up"
			@wheel.prevent="orbit.zoom"
			@dblclick="orbit.reset"
			@keydown="orbit.key"
		/>
		<div v-if="ready" class="tools">
			<UFieldGroup size="xs" role="group" aria-label="投影">
				<UButton
					v-for="[value, text] in PROJECTIONS"
					:key="value"
					color="neutral"
					variant="outline"
					active-variant="soft"
					:active="projection === value"
					:aria-pressed="projection === value"
					@click="projection = value"
					>{{ text }}</UButton
				>
			</UFieldGroup>
			<UButton
				size="xs"
				color="neutral"
				variant="outline"
				icon="i-lucide-grid-3x3"
				active-variant="soft"
				:active="mode === 'wire'"
				:aria-pressed="mode === 'wire'"
				@click="mode = mode === 'wire' ? 'color' : 'wire'"
				>ワイヤーフレーム</UButton
			>
		</div>
		<ViewGizmo v-if="ready" :angle="camera" @look="orbit.look" />
		<div v-if="ready" class="foot">
			<slot />
			<ModelMotion :motion="motion" />
		</div>
		<slot v-else name="state" />
	</div>
</template>
