<script setup lang="ts">
import type { ModelStage } from "~/composables/useModelStage"
import type { WorldStage } from "~/composables/useWorldStage"

const props = defineProps<{
	stage: ModelStage | WorldStage
	name: string
	label: string
	problem?: string
	progress?: number | null
	notice?: string | null
	bare?: boolean
}>()
const { ready, camera, projection, orbit } = props.stage
const figures = "motion" in props.stage ? props.stage : null
const mode = figures?.mode
const { pointed } = orbit
const canvas = useTemplateRef("canvas")
const HELP =
	"ドラッグか矢印キーで回転、右ドラッグか Shift を押しながらの操作で移動、ホイールで拡大縮小、ダブルクリックか Home キーで元に戻します。"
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
			:aria-label="`${name} の形状。${HELP}`"
			:class="{ pointed }"
			@pointerdown="orbit.down"
			@pointermove="orbit.move"
			@pointerup="orbit.up"
			@pointercancel="orbit.up"
			@mousedown.middle.prevent
			@contextmenu.prevent
			@blur="orbit.blur"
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
			<LensMenu v-if="projection === 'persp'" />
			<ToggleButton
				v-if="figures"
				icon="i-lucide-grid-3x3"
				:model-value="mode === 'wire'"
				@update:model-value="mode = $event ? 'wire' : 'color'"
				>ワイヤーフレーム</ToggleButton
			>
			<slot name="tools" />
			<HelpTip :text="HELP" />
		</div>
		<ViewGizmo v-if="ready" :angle="camera" @look="orbit.look" />
		<div v-if="ready" class="foot">
			<span v-if="problem || notice" class="loading" :role="problem ? 'alert' : 'status'">{{
				problem || notice
			}}</span>
			<slot name="foot"><ModelMotion v-if="figures && !bare" :motion="figures.motion" /></slot>
		</div>
		<div v-else class="state" :role="problem ? 'alert' : 'status'">
			<UProgress v-if="!problem" :model-value="progress ?? null" size="xs" :aria-label="label" />
			<span>{{ problem || label }}</span>
		</div>
	</div>
</template>
