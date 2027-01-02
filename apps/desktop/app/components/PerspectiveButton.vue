<script setup lang="ts">
const active = defineModel<boolean>({ required: true })
const { degrees, millimeters, isStandard, reset, MIN, MAX, STANDARD } = useLens()
const open = ref(false)

function press(next: boolean) {
	if (next && !active.value) active.value = true
	else open.value = next
}
watch(active, (on) => {
	if (!on) open.value = false
})
</script>

<template>
	<UPopover :open="open" :content="{ side: 'bottom', align: 'start' }" @update:open="press">
		<UButton
			color="neutral"
			variant="outline"
			active-variant="soft"
			:active="active"
			:aria-pressed="active"
			:trailing-icon="active ? 'i-lucide-chevron-down' : undefined"
			>透視投影{{ active ? ` ${degrees}°` : "" }}</UButton
		>
		<template #content>
			<div class="lens">
				<div class="head">
					<strong>視野角</strong>
					<HelpTip
						text="縦の視野角です。広いほど遠近感が強くなります。mm は 35mm フルサイズのレンズに換算した値です。3D 表示のすべてに共通の設定です。"
					/>
					<span>{{ degrees }}°・約{{ millimeters }}mm</span>
				</div>
				<USlider v-model="degrees" :min="MIN" :max="MAX" size="xs" aria-label="視野角" />
				<span v-if="isStandard" class="standard"><UIcon name="i-lucide-check" />VRChat 標準</span>
				<UButton v-else size="xs" variant="outline" color="neutral" @click="reset"
					>VRChat 標準（{{ STANDARD }}°）に戻す</UButton
				>
			</div>
		</template>
	</UPopover>
</template>

<style scoped>
.lens {
	display: grid;
	gap: 10px;
	justify-items: start;
	width: 240px;
	padding: 12px;
}
.head {
	display: flex;
	align-items: center;
	gap: 6px;
	width: 100%;
	span {
		margin-left: auto;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
}
.standard {
	display: flex;
	align-items: center;
	gap: 4px;
	min-height: 24px;
	color: var(--muted);
}
</style>
