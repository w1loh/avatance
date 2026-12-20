<script setup lang="ts">
const colors = useBoardColors()
const same = (a: BoardColors) => a.back === colors.value.back && a.text === colors.value.text
const pickers = [
	["back", "背景"],
	["text", "文字"],
] as const
</script>

<template>
	<div class="board-colors">
		<div role="group" aria-label="配色" class="presets">
			<UTooltip v-for="preset in BOARD_PRESETS" :key="preset.name" :text="preset.name"
				><button
					type="button"
					class="swatch"
					:aria-label="preset.name"
					:aria-pressed="same(preset.colors)"
					:style="{ background: preset.colors.back, color: preset.colors.text }"
					@click="colors = { ...preset.colors }"
				>
					Aa
				</button></UTooltip
			>
		</div>
		<UPopover v-for="[key, label] in pickers" :key="key"
			><UButton variant="ghost" size="sm"
				><span class="chip" :style="{ background: colors[key] }" />{{ label }}</UButton
			><template #content
				><UColorPicker
					:model-value="colors[key]"
					format="hex"
					class="p-2"
					@update:model-value="$event && (colors = { ...colors, [key]: $event.toLowerCase() })" /></template
		></UPopover>
	</div>
</template>

<style scoped>
.board-colors {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px;
}
.presets {
	display: flex;
	gap: 6px;
}
.swatch {
	width: 32px;
	height: 24px;
	border: 1px solid var(--line);
	border-radius: 4px;
	font-size: 11px;
	font-weight: 600;
	cursor: pointer;
	&[aria-pressed="true"] {
		outline: 2px solid var(--text);
		outline-offset: 1px;
	}
}
.chip {
	width: 14px;
	height: 14px;
	border: 1px solid var(--line);
	border-radius: 3px;
}
</style>
