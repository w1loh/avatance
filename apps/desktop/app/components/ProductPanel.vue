<script setup lang="ts">
import type { ProductDetail } from "~/types"

const props = defineProps<{ id: string }>()
const { product } = useSync()
const { selected, panelTab } = useNav()
const { releaseRequest } = useRequests()
const { attempt } = useNotice()
const { hide, show, trash, restore, purge, exclude } = useProductActions()
const { ask } = useModals()
const { data: detail } = useLive(() => api<ProductDetail>("GET", `/products/${props.id}`), {
	domains: ["library", "indexes", "projects"],
	key: () => props.id,
	failed: () => {
		selected.value = null
	},
})
const summary = computed(() => product(detail.value?.product.id))
const body = ref<HTMLElement>()
const packageId = ref("")
const tabs = computed(() => [
	{ label: "詳細", value: "detail", icon: "i-lucide-info", count: 0 },
	{
		label: "バージョン",
		value: "versions",
		icon: "i-lucide-history",
		count:
			(detail.value!.index?.releases.length ?? 0) +
			detail.value!.packages.reduce((n, p) => n + p.releases.filter((r) => !r.deletedAt).length, 0),
	},
])
const ignorable = computed(
	() => !!detail.value?.product.boothItemId && !detail.value.packages.some((p) => p.releases.length),
)

watch(detail, async (next, old) => {
	if (!next) return
	if (!next.packages.some((p) => p.id === packageId.value)) packageId.value = next.packages[0]?.id ?? ""
	if (old?.product.id === next.product.id) return
	await nextTick()
	body.value?.scrollTo(0, 0)
})

const shown = computed(() => detail.value!.product.id)
const patch = (change: Record<string, unknown>) => attempt(() => api("PATCH", `/products/${shown.value}`, change))
function rename(event: KeyboardEvent) {
	if (isComposing(event)) return
	event.preventDefault()
	;(event.target as HTMLElement).blur()
}
async function ignore() {
	const { boothItemId, name } = detail.value!.product
	if (await exclude(boothItemId!, name)) selected.value = null
}
async function removeIndexed() {
	if (
		!(await ask(
			detail.value!.source
				? "この商品を VCC・ALCOM と一覧から除外します。移行元の商品は一覧に戻ります。"
				: "この商品を VCC・ALCOM と一覧から除外します。",
			"除外",
		))
	)
		return
	if ((await attempt(() => api("DELETE", `/indexes/${detail.value!.index!.packageId}`))).ok) selected.value = null
}
</script>

<template>
	<aside class="panel">
		<template v-if="detail && summary">
			<header>
				<CategoryIcon :id="detail.product.categoryId" />
				<DraftInput
					area
					autoresize
					:rows="1"
					variant="ghost"
					:ui="{ base: 'font-semibold text-sm/5' }"
					:value="detail.product.name"
					maxlength="300"
					aria-label="商品名"
					@keydown.enter="rename"
					@change="patch({ name: $event.replace(/\s*\n\s*/g, ' ') })"
				/>
				<UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					aria-label="閉じる"
					@click="selected = null"
				/>
			</header>
			<div v-if="detail.product.deletedAt" class="banner">
				<div>ゴミ箱にあります。</div>
				<UButton icon="i-lucide-undo-2" @click="restore([shown])">復元</UButton>
				<UButton icon="i-lucide-trash-2" color="error" @click="purge([shown])">完全に削除</UButton>
			</div>
			<div v-else-if="detail.product.hidden" class="banner">
				<div>非表示にしています。</div>
				<UButton icon="i-lucide-eye" @click="show([shown])">再表示</UButton>
			</div>
			<div class="panel-tabs">
				<UTabs v-model="panelTab" :items="tabs" :content="false" variant="link" aria-label="商品の表示内容"
					><template #trailing="{ item }"><small v-if="item.count">{{ item.count }}</small></template></UTabs
				>
			</div>

			<div ref="body" class="panel-body">
				<ProductDetails
					v-if="panelTab === 'detail'"
					:key="shown"
					v-model:package-id="packageId"
					:detail="detail"
					:avatars="summary.avatars"
					:unlinked="summary.hasError"
				/>
				<ProductVersions v-else :key="shown" v-model:package-id="packageId" :detail="detail" />
			</div>

			<footer v-if="!detail.product.deletedAt" class="actions">
				<template v-if="panelTab === 'detail'">
					<UTooltip v-if="!detail.product.hidden" :text="HIDE_TIP"
						><UButton icon="i-lucide-eye-off" @click="hide([shown])">非表示</UButton></UTooltip
					>
					<template v-if="detail.product.kind === 'manual'">
						<UTooltip
							v-if="ignorable"
							text="一覧から除外し、今後この商品のダウンロードを検知しても登録しません。VRChat 以外の商品などに使用します。"
							><UButton icon="i-lucide-ban" @click="ignore">今後の登録対象から除外</UButton></UTooltip
						>
						<UButton icon="i-lucide-trash-2" color="error" @click="trash([shown])">商品をゴミ箱へ</UButton>
					</template>
					<UButton v-else icon="i-lucide-ban" color="error" @click="removeIndexed">一覧から除外</UButton>
				</template>
				<UTooltip
					v-else-if="detail.product.kind === 'manual'"
					text="この商品に新しいバージョンやファイルを追加します。"
					><UButton
						icon="i-lucide-package-plus"
						variant="solid"
						@click="releaseRequest = { productId: shown }"
						>リリースを作成</UButton
					></UTooltip
				>
			</footer>
		</template>
	</aside>
</template>
