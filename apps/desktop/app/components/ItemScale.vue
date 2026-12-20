<script setup lang="ts">
const { scale, reset, MIN, MAX, STEP } = useItemScale()
</script>

<template>
	<div class="item-scale">
		<USlider v-model="scale" :min="MIN" :max="MAX" :step="STEP" size="xs" aria-label="表示の大きさ" />
		<UTooltip text="100% に戻す（Ctrl＋ホイールでも変更可能）"
			><UButton
				variant="ghost"
				size="sm"
				:disabled="scale === 100"
				aria-label="表示の大きさを 100% に戻す"
				@click="reset"
				>{{ scale }}%</UButton
			></UTooltip
		>
	</div>
</template>
