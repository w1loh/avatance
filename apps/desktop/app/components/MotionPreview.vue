<script setup lang="ts">
import type { FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode }>()
const { attempt } = useNotice()
const clips = useClipMotions(props.node)
const { listed, problem, note } = clips
const stage = useModelStage(clips)
const { motion, playing, moving } = stage.motion
const { items, chosen, prefabs, prefab, pick, ...actor } = useMotionActor(stage)
const choices = computed(() => listed.value.map(({ id, label }) => ({ label, value: id as string | null })))
const current = computed(() => listed.value.find(({ id }) => id === motion.value))
const label = computed(() => (playing.value ? "一時停止" : "再生"))
const saving = ref(false)

async function keep() {
	saving.value = true
	await attempt(() => clips.keep(current.value!), `「${current.value!.label}」を姿勢と動きの一覧に追加しました。`)
	saving.value = false
}
onMounted(async () => {
	await clips.open()
	motion.value = listed.value[0]?.id ?? null
})
</script>

<template>
	<ModelStage
		:stage="stage"
		:name="node.name"
		:label="actor.label.value"
		:progress="actor.progress.value"
		:problem="actor.problem.value"
		:notice="problem || actor.notice.value"
	>
		<template #foot>
			<div class="motion" role="group" aria-label="動き">
				<SelectField v-model="chosen" size="xs" class="w-44" :items="items" aria-label="アバター" />
				<PrefabSelect
					class="w-56"
					:prefabs="prefabs"
					name="アバター"
					:model-value="prefab"
					@update:model-value="pick($event!)"
				/>
				<SelectField
					v-if="choices.length > 1"
					v-model="motion"
					size="xs"
					class="w-56"
					:items="choices"
					aria-label="動き"
				/>
				<UButton
					v-if="moving && !problem"
					size="xs"
					color="neutral"
					variant="outline"
					:icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
					:aria-label="label"
					:title="label"
					@click="playing = !playing"
				/>
				<UButton
					v-if="current && !problem"
					size="xs"
					color="neutral"
					variant="outline"
					icon="i-lucide-list-plus"
					:loading="saving"
					title="ほかのモデルのプレビューと試着室でも選択できるようになります"
					@click="keep"
					>一覧に追加</UButton
				>
			</div>
		</template>
	</ModelStage>
	<p v-if="note" class="note">一覧に表示していない動き：{{ note }}</p>
</template>
