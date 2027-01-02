<script setup lang="ts">
import type { Product, ProjectItem } from "~~/shared/types"

export type ItemAction = "update" | "files" | "reinstall" | "move" | "mistaken" | "remove"

const props = defineProps<{ item: ProjectItem; product?: Product; on: boolean; missing: boolean }>()
const emit = defineEmits<{ select: []; action: [kind: ItemAction] }>()

const remarks = computed(() => itemRemarks(props.item))
const recommended = computed(() => recommendedMethod(props.item))
const assets = computed(() => props.item.place === "assets")
const actions = computed(() => {
	const { item, missing } = props
	const entry = (kind: ItemAction, label: string, icon: string, extra: Record<string, unknown> = {}) => ({
		label,
		icon,
		...extra,
		onSelect: () => emit("action", kind),
	})
	return [
		isUpdatable(item) && entry("update", `${item.newer} に更新`, "i-lucide-circle-arrow-up", { disabled: missing }),
		assets.value && entry("files", "ファイルの一覧", "i-lucide-files"),
		isReinstallable(item) && entry("reinstall", "再導入", "i-lucide-rotate-ccw", { disabled: missing }),
		!item.migrated && entry("move", "導入方法の変更", "i-lucide-arrow-left-right"),
		assets.value && entry("mistaken", "誤判定として外す", "i-lucide-circle-off"),
		assets.value &&
			item.present > 0 &&
			entry("remove", "削除", "i-lucide-trash-2", { color: "error", disabled: missing }),
	].filter((a) => !!a)
})
</script>

<template>
	<tr :class="{ on }" @click="emit('select')">
		<td>
			<ProductCell
				:product="product"
				:name="item.name"
				:note="[item.packageName, shortList(item.entries)].filter(Boolean).join(' / ') || product?.shop"
				><button type="button" class="row-name">{{ item.name }}</button></ProductCell
			>
		</td>
		<td>
			{{ item.versions.join(" / ") }}
			<template v-if="item.newer">
				<p class="note">手持ち: {{ item.newer }}</p>
				<p v-if="!assets" class="note">VCC・ALCOM で更新してください</p>
			</template>
		</td>
		<td>
			<p v-for="text in remarks" :key="text" class="note">{{ text }}</p>
			<UTooltip
				v-for="need in item.needs"
				:key="need.name"
				:text="`${need.name} ${need.range} が必要です。VCC・ALCOM で追加してください。`"
				><p class="problem">
					{{ needText(need) }}
				</p></UTooltip
			>
			<template v-if="item.duplicate">
				<p class="problem">Assets と Packages で重複</p>
				<p v-if="recommended" class="note">販売者の推奨: {{ recommended }}</p>
			</template>
			<p v-else-if="differsFromSeller(item)" class="note">販売者の推奨: {{ recommended }}</p>
		</td>
		<td>
			{{ assets ? "Assets" : "Packages" }}
			<p v-if="item.folders.length" class="note">{{ shortList(item.folders) }}</p>
		</td>
		<td class="size">{{ assets ? formatSize(item.size) : "" }}</td>
		<td>
			<UDropdownMenu v-if="actions.length" :items="actions"
				><UButton icon="i-lucide-ellipsis" variant="ghost" size="xs" aria-label="操作" @click.stop
			/></UDropdownMenu>
		</td>
	</tr>
</template>

<style scoped>
.size {
	text-align: right;
	white-space: nowrap;
}
</style>
