<script setup lang="ts">
import type { InstallItem, InstallPlan } from "~~/shared/types"
import type { InstallCounts, InstallKind } from "~/composables/useInstallPlan"

const KINDS: Record<InstallKind, string> = {
	add: "追加",
	same: "導入済み",
	old: "別のバージョンやバリエーションの内容",
	edited: "内容が異なる",
	managed: "Packages に導入済み",
	conflict: "衝突",
	folder: "",
}

const props = defineProps<{
	plan: InstallPlan
	counts: InstallCounts
	writes: number
	target: string
	summary: string
}>()
const replace = defineModel<"none" | "old" | "all">("replace", { required: true })
const differing = computed(() => props.counts.old + props.counts.edited)
const groups = computed(() => {
	const items = new Map<InstallKind, InstallItem[]>()
	for (const item of props.plan.items) {
		const list = items.get(item.kind)
		if (list) list.push(item)
		else items.set(item.kind, [item])
	}
	return (Object.keys(KINDS) as InstallKind[])
		.filter((kind) => items.has(kind))
		.map((kind) => ({ kind, label: KINDS[kind], items: items.get(kind)! }))
})
const changes = computed(() => [
	{ value: "none", label: "現在の内容を維持" },
	...(props.counts.old && props.counts.edited
		? [{ value: "old", label: `別のバージョンやバリエーションから変更のない${props.counts.old}件のみ上書き` }]
		: []),
	{ value: "all", label: `${differing.value}件すべてを上書き` },
])
</script>

<template>
	<dl>
		<dt>導入先</dt>
		<dd>{{ target }}</dd>
		<dt>素材</dt>
		<dd>{{ summary }}</dd>
		<dt>追加</dt>
		<dd>{{ counts.add }}件{{ counts.add ? `（${formatSize(plan.size)}）` : "" }}</dd>
	</dl>
	<p v-if="plan.hasScripts" class="banner">
		プログラムを含む素材です。Unity
		でプロジェクトを開くと、プログラムが動作します。信頼可能な販売者のもののみ導入してください。
	</p>
	<p v-if="counts.conflict" class="problem">
		同じ場所に別の素材があるため、導入は不可能です。「衝突」のファイルを Unity で移動または削除してください。
	</p>
	<template v-else-if="differing">
		<URadioGroup v-model="replace" :items="changes" legend="内容の異なるファイル" :ui="{ label: 'font-normal' }" />
		<p class="note">上書きする場合は元のファイルをアプリの保存先の「backups/projects」に複製します。</p>
	</template>
	<FoldSection
		v-for="g in groups"
		:key="g.kind"
		:title="`${g.label}（${g.items.length}）`"
		:open="g.kind === 'conflict'"
		><ul class="paths">
			<li v-for="i in g.items" :key="i.path">{{ i.path }}</li>
		</ul></FoldSection
	>
	<FoldSection
		v-if="plan.leftover.length"
		:title="`ほかのバージョンのみに含まれるファイル（${plan.leftover.length}）`"
		tip="導入後もプロジェクトに残ります。不要な場合は Unity で削除してください。"
		><ul class="paths">
			<li v-for="path in plan.leftover" :key="path">{{ path }}</li>
		</ul></FoldSection
	>
	<p v-if="!writes && !counts.conflict" class="note">
		{{
			differing
				? "追加するファイルはありません。バージョンを変更する場合は上書きを選択してください。"
				: "導入済みのため、追加するファイルはありません。"
		}}
	</p>
</template>
