<script setup lang="ts">
const { degrees, millimeters, isStandard, reset, MIN, MAX, STANDARD } = useLens()
</script>

<template>
	<UPopover :content="{ side: 'bottom', align: 'start' }">
		<UButton size="xs" color="neutral" variant="outline" icon="i-lucide-aperture"
			>{{ degrees }}°{{ isStandard ? "（VRChat 標準）" : "" }}</UButton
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
				<UButton size="xs" variant="outline" color="neutral" :disabled="isStandard" @click="reset"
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
</style>
