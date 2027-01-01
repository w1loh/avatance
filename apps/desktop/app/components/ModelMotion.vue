<script setup lang="ts">
import { MOTION_FILES } from "~/utils/motion/read"

const props = defineProps<{ motion: ReturnType<typeof useModelMotion> }>()
const { clips, posable, motion: chosen, clip, playing, moving } = props.motion
const NONE = -1
const { tryRead } = useNotice()
const { motions, load } = useMotionFiles()
const loading = ref(false)
const motionItems = computed(() => [
	{ label: "元の姿勢", value: null },
	...motions.value.map(({ id, label }) => ({ label, value: id })),
])
const clipItems = computed(() => [
	{ label: "なし", description: undefined, value: NONE },
	...clips.value.map(({ path }, value) => assetChoice(path, value)),
])
async function add([file]: File[]) {
	if (!file) return
	loading.value = true
	const added = await tryRead(() => load(file))
	loading.value = false
	if (added.ok) chosen.value = added.value
}
const label = computed(() => (playing.value ? "一時停止" : "再生"))
</script>

<template>
	<div v-if="posable || clips.length" class="motion" role="group" aria-label="動き">
		<template v-if="posable">
			<SelectField v-model="chosen" size="xs" class="w-36" :items="motionItems" aria-label="姿勢と動き" />
			<FileButton
				single
				size="xs"
				color="neutral"
				variant="outline"
				:accept="MOTION_FILES.join(',')"
				:loading="loading"
				:title="`動きのファイルを読み込み（${MOTION_FILES.join('、')}）`"
				@choose="add"
				>動きを読み込み</FileButton
			>
		</template>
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
