<script setup lang="ts">
defineProps<{ shown: string | null; playing: boolean }>()
const emit = defineEmits<{ play: [id: string] }>()
const { listed, arrangeMotions, showMotion, renameMotion, removeMotion } = useMotions()
const { ids, dragged, start, hold, over, drop, end, press } = useReorder(
	() => listed.value.map(({ id }) => id),
	arrangeMotions,
)
const rows = computed(() => {
	const known = new Map(listed.value.map((motion) => [motion.id, motion]))
	return ids.value.flatMap((id) => known.get(id) ?? [])
})
</script>

<template>
	<ul class="motion-list" @dragover="hold" @drop="drop">
		<li
			v-for="(m, i) in rows"
			:key="m.id"
			:class="{ dragged: m.id === dragged, off: m.hidden, shown: m.id === shown }"
			@dragover="over(m.id)"
		>
			<UButton
				icon="i-lucide-grip-vertical"
				variant="ghost"
				class="handle"
				draggable="true"
				:aria-label="`「${m.label}」を並べ替え（${rows.length}件中${i + 1}番目）`"
				@dragstart="start($event, m.id)"
				@dragend="end"
				@keydown="press($event, m.id)"
			/>
			<UButton
				:icon="m.id === shown && playing ? 'i-lucide-pause' : 'i-lucide-play'"
				variant="ghost"
				:aria-label="`「${m.label}」を${m.id === shown && playing ? '一時停止' : '再生'}`"
				@click="emit('play', m.id)"
			/>
			<DraftInput
				v-if="m.own"
				variant="ghost"
				class="name"
				:value="m.label"
				maxlength="100"
				:aria-label="`「${m.label}」の名前`"
				@change="renameMotion(m, $event)"
				@keydown.enter="!isComposing($event) && ($event.target as HTMLElement).blur()"
			/>
			<button v-else type="button" class="name" tabindex="-1" aria-hidden="true" @click="emit('play', m.id)">
				{{ m.label }}
			</button>
			<UButton
				v-if="m.own"
				icon="i-lucide-trash-2"
				variant="ghost"
				:aria-label="`「${m.label}」を削除`"
				@click="removeMotion(m)"
				>削除</UButton
			>
			<UButton
				v-else
				:icon="m.hidden ? 'i-lucide-eye' : 'i-lucide-eye-off'"
				variant="ghost"
				:aria-label="`「${m.label}」を${m.hidden ? '再表示' : '非表示'}`"
				@click="showMotion(m, m.hidden)"
				>{{ m.hidden ? "再表示" : "非表示" }}</UButton
			>
		</li>
	</ul>
</template>
