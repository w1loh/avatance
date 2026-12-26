<script setup lang="ts">
import { MOTIONS } from "~/utils/motions"

const props = defineProps<{ motion: ReturnType<typeof useModelMotion> }>()
const { clips, posable, motion: chosen, clip, playing, moving } = props.motion
const NONE = -1
const motions = [{ label: "元の姿勢", value: null }, ...MOTIONS.map(({ id, label }) => ({ label, value: id }))]
const clipItems = computed(() => [
	{ label: "なし", description: undefined, value: NONE },
	...clips.value.map(({ path }, value) => {
		const at = path.lastIndexOf("/")
		return { label: path.slice(at + 1).replace(/\.anim$/i, ""), description: path.slice(0, Math.max(at, 0)), value }
	}),
])
const label = computed(() => (playing.value ? "一時停止" : "再生"))
</script>

<template>
	<div v-if="posable || clips.length" class="motion" role="group" aria-label="動き">
		<SelectField v-if="posable" v-model="chosen" size="xs" class="w-36" :items="motions" aria-label="姿勢と動き" />
		<USelectMenu
			v-if="clips.length"
			size="xs"
			class="w-48"
			:items="clipItems"
			value-key="value"
			:filter-fields="['label', 'description']"
			:model-value="clip ?? undefined"
			placeholder="アニメーションを選択"
			:search-input="{ placeholder: 'アニメーションを検索' }"
			aria-label="アニメーション"
			@update:model-value="clip = $event === NONE ? null : $event"
		/>
		<UButton
			v-if="moving"
			size="xs"
			color="neutral"
			variant="outline"
			:icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
			:aria-label="label"
			:title="label"
			@click="playing = !playing"
		/>
	</div>
</template>
