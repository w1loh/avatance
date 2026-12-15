<script setup lang="ts">
import type { Offer, OfferCheck } from "~~/shared/types"

const props = defineProps<{ offer: Offer }>()
const { state } = useSync()
const { selected, panelTab, go } = useNav()
const { offerId, registeredId } = useRequests()
const { attempt } = useNotice()
const found = ref<OfferCheck | null>(null)
const problem = ref("")
const busy = ref(false)
const mode = ref<"migrate" | "separate">("separate")
const sourceId = ref("")
const required = computed(() => found.value?.sources[0]?.reason === "id")
const modes = computed(() => [
	{
		label: "移行する",
		value: "migrate",
		description:
			"フォルダ、タグ、メモ、対応アバター、画像を引き継ぎ、移行元を一覧から除外します。移行元のファイルは残ります。",
	},
	{ label: "別の商品として登録", value: "separate", disabled: required.value },
])
const movable = computed(
	() =>
		!props.offer.before &&
		!props.offer.conflict &&
		state.value!.products.some((p) => p.kind === "manual" && p.packageCount) &&
		found.value?.sources.length !== 0,
)
const path = `/offers/${props.offer.packageId}`
const rekeyed = computed(() => !!props.offer.before && props.offer.before.fingerprint !== props.offer.fingerprint)

async function check() {
	problem.value = ""
	try {
		const result = await api<OfferCheck>("POST", `${path}/check`)
		const [first] = result.sources
		if (!found.value && first?.reason) {
			sourceId.value = first.packageId
			if (first.reason !== "item") mode.value = "migrate"
		}
		found.value = result
	} catch (error) {
		problem.value = (error as Error).message
	}
}
onMounted(() => {
	if (!props.offer.conflict) check()
})
async function accept() {
	busy.value = true
	const first = !props.offer.before
	const migrating = movable.value && mode.value === "migrate"
	const result = await attempt(
		() => api<{ productId: string }>("POST", `${path}/accept`, { sourceId: migrating ? sourceId.value : null }),
		migrating ? "移行しました。" : "登録しました。",
	)
	busy.value = false
	if (!result.ok) return
	offerId.value = null
	go("all")
	if (migrating) panelTab.value = "versions"
	selected.value = result.value.productId
	if (first) registeredId.value = result.value.productId
}
async function decline() {
	if ((await attempt(() => api("DELETE", path))).ok) offerId.value = null
}
</script>

<template>
	<BaseModal
		:title="offer.before ? '登録内容の変更' : '配布インデックスの登録'"
		width="max-w-150"
		@close="offerId = null"
	>
		<p v-if="rekeyed" class="banner error">
			登録済みの「{{
				offer.name
			}}」と、署名鍵が異なります。販売者以外が作成したファイルの可能性があります。販売者による変更の案内を確認できない場合は、登録しないでください。
		</p>
		<p v-else-if="offer.before">登録済みの「{{ offer.name }}」と、公開先の URL が異なります。署名鍵は同一です。</p>
		<p v-else>
			登録すると、更新の自動確認と Packages 導入が可能になります。販売者と商品に誤りがないか確認してください。
		</p>
		<dl>
			<dt>商品</dt>
			<dd>{{ offer.name }}</dd>
			<dt>作者（自己申告）</dt>
			<dd>{{ offer.author || "記載なし" }}</dd>
			<dt>入手元</dt>
			<dd v-if="offer.item">BOOTH「{{ offer.item.name }}」<small>{{ offer.item.shop }}</small></dd>
			<dd v-else class="problem">未確認。BOOTH で購入した商品に付属するファイルか、確認してください。</dd>
			<dt>公開先</dt>
			<dd>
				{{ offer.host
				}}<small v-if="offer.before && offer.before.url !== offer.url">変更前: {{ offer.before.url }}</small>
			</dd>
			<dt>パッケージ ID</dt>
			<dd>{{ offer.packageId }}</dd>
			<dt>署名鍵</dt>
			<dd>{{ offer.fingerprint }}<small v-if="rekeyed">変更前: {{ offer.before!.fingerprint }}</small></dd>
			<dt>最新のバージョン</dt>
			<dd>
				{{
					found
						? (found.latest ?? "公開中のバージョンなし")
						: problem || offer.conflict
							? "未取得"
							: "確認中…"
				}}
			</dd>
		</dl>
		<p v-if="offer.conflict" class="problem" role="alert">{{ offer.conflict }}</p>
		<div v-else-if="problem" class="row" role="alert">
			<p class="problem">{{ problem }}</p>
			<span class="spacer" /><UButton icon="i-lucide-refresh-cw" @click="check">再確認</UButton>
		</div>
		<fieldset v-if="movable && !problem" class="migration" :disabled="!found">
			<URadioGroup
				v-model="mode"
				:items="modes"
				legend="手動管理の商品との関係"
				:disabled="!found"
				:ui="{ label: 'font-normal' }"
			/>
			<SourceSelect
				v-model="sourceId"
				:sources="found?.sources ?? []"
				:disabled="!found || mode === 'separate' || required"
			/>
		</fieldset>
		<p class="note">
			署名は以後の更新が同じ販売者によるものであることの証明です。素材の内容の安全性を保証するものではありません。
		</p>
		<template #footer>
			<UButton :disabled="busy" @click="decline">登録しない</UButton><span class="spacer" />
			<UButton
				icon="i-lucide-check"
				variant="solid"
				:color="rekeyed ? 'error' : 'neutral'"
				:disabled="busy || !found || (movable && mode === 'migrate' && !sourceId)"
				@click="accept"
				:loading="busy"
				>{{
					rekeyed
						? "鍵の変更を承認"
						: offer.before
							? "変更を承認"
							: movable && mode === "migrate"
								? "移行して登録"
								: "登録"
				}}</UButton
			>
		</template>
	</BaseModal>
</template>
