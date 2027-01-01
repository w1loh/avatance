<script setup lang="ts">
const props = defineProps<{ motion: ListedMotion; place: number; total: number; shown: boolean; playing: boolean }>()
const emit = defineEmits<{
	play: []
	grab: [event: DragEvent]
	over: []
	release: []
	press: [event: KeyboardEvent]
}>()
const { showMotion, renameMotion, removeMotion } = useMotions()
const quoted = computed(() => `「${props.motion.label}」`)
</script>

<template>
	<li :class="{ off: motion.hidden, shown }" @dragover="emit('over')">
		<UButton
			icon="i-lucide-grip-vertical"
			variant="ghost"
			class="handle"
			draggable="true"
			:aria-label="`${quoted}を並べ替え（${total}件中${place}番目）`"
			@dragstart="emit('grab', $event)"
			@dragend="emit('release')"
			@keydown="emit('press', $event)"
		/>
		<UButton
			:icon="playing ? 'i-lucide-pause' : 'i-lucide-play'"
			variant="ghost"
			:aria-label="`${quoted}を${playing ? '一時停止' : '再生'}`"
			@click="emit('play')"
		/>
		<template v-if="motion.own">
			<DraftInput
				variant="ghost"
				class="name"
				:value="motion.label"
				maxlength="100"
				:aria-label="`${quoted}の名前`"
				@change="renameMotion(motion, $event)"
				@keydown.enter="!isComposing($event) && ($event.target as HTMLElement).blur()"
			/>
			<UButton
				icon="i-lucide-trash-2"
				variant="ghost"
				:aria-label="`${quoted}を削除`"
				@click="removeMotion(motion)"
				title="削除"
				><span class="word">削除</span></UButton
			>
		</template>
		<template v-else>
			<button type="button" class="name" tabindex="-1" aria-hidden="true" @click="emit('play')">
				{{ motion.label }}
			</button>
			<UButton
				:icon="motion.hidden ? 'i-lucide-eye' : 'i-lucide-eye-off'"
				variant="ghost"
				:aria-label="`${quoted}を${motion.hidden ? '再表示' : '非表示'}`"
				@click="showMotion(motion, motion.hidden)"
				:title="motion.hidden ? '再表示' : '非表示'"
				><span class="word">{{ motion.hidden ? "再表示" : "非表示" }}</span></UButton
			>
		</template>
	</li>
</template>

<style scoped>
li {
	display: flex;
	align-items: center;
	gap: 4px;
	min-height: 36px;
	border-bottom: 1px solid var(--line);
}
.handle {
	cursor: grab;
}
.name {
	flex: 1;
	min-width: 0;
	overflow-wrap: anywhere;
}
button.name {
	align-self: stretch;
	padding: 0 10px;
	text-align: left;
}
.off .name {
	color: var(--muted);
}
:is(.dragged, .shown) {
	background: var(--hover);
}
@container (max-width: 300px) {
	.word {
		display: none;
	}
}
</style>
