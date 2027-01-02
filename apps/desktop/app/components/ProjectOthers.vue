<script setup lang="ts">
import type { ProjectDetail } from "~~/shared/types"

const props = defineProps<{ placed: ProjectDetail["placed"]; unknown: ProjectDetail["unknown"] }>()
const rowOf = (name: string, files: number) => ({ key: name, label: name, value: `${files}件` })
const placedRows = computed(() => props.placed.map(({ folder, files }) => rowOf(folder, files)))
const unknownRows = computed(() => props.unknown.map(({ name, files }) => rowOf(name, files)))
</script>

<template>
	<template v-if="placedRows.length">
		<h3>
			個別に導入したファイル<HelpTip
				text="「ファイル構成」から個別に導入したファイルです。「Assets/Avatance」の内部をフォルダごとに表示します。"
			/>
		</h3>
		<CountTable columns="project-placed" head="フォルダ" :rows="placedRows" />
	</template>
	<template v-if="unknownRows.length">
		<h3>
			判別対象外のフォルダ<HelpTip
				text="Assets 直下のうち、登録済みの商品と一致する素材がないフォルダです。未登録の商品のほか、自作のファイルや Unity が作成したフォルダも含まれています。"
			/>
		</h3>
		<CountTable columns="project-unknown" head="フォルダ" :rows="unknownRows" />
	</template>
</template>

<style scoped>
h3 {
	display: flex;
	align-items: center;
	gap: 4px;
	margin-block: 16px 4px;
}
</style>
