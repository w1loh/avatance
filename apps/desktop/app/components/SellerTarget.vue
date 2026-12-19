<script setup lang="ts">
import type { SellerData } from "~~/shared/types"
import type { SellerRequest } from "~/types"

const props = defineProps<{ request: SellerRequest; data: SellerData }>()
const { sellerRequest } = useRequests()
const { toast } = useNotice()
const { tab, variantId, variants, addVariant, addHashes, openShop } = useSeller()
const NEW = ""
const form = reactive({ target: NEW, name: props.request.name, variant: "通常版" })
const busy = ref(false)
const targets = computed(() => [
	{ label: "新しい商品として追加", value: NEW },
	...props.data.items.flatMap((item) =>
		item.variants.map((v) => ({ label: `${item.name} / ${v.name}`, value: v.id })),
	),
])
const { release } = props.request
const vpm = release.files.find((f) => f.inspection.vpm)?.inspection.vpm
form.target = variants.value.find((v) => v.packageId === vpm?.name)?.id ?? NEW

onMounted(() => {
	if (props.data.profile) return
	toast("先にショップ情報を入力してください。", true)
	openShop("seller-profile")
	sellerRequest.value = null
})
async function save() {
	busy.value = true
	const id =
		form.target || (await addVariant({ name: form.name }, { name: form.variant, packageId: vpm?.name })).value?.id
	const target = variants.value.find((v) => v.id === id)
	const files = release.files
		.filter((f) => f.kind === "unity")
		.map((f) => ({ sha256: f.hash, version: release.version }))
	if (target && (await addHashes(target, files, { version: release.version, deps: release.deps })).ok) {
		tab.value = "items"
		variantId.value = target.id
		sellerRequest.value = null
	}
	busy.value = false
}
</script>

<template>
	<BaseModal v-if="data.profile" title="掲載先の選択" @close="sellerRequest = null">
		<form id="seller-target" class="form" @submit.prevent="save">
			<p>「{{ request.name }}」{{ release.version }} のファイルを下書きに追加します。</p>
			<FieldRow label="掲載先"><SelectField v-model="form.target" :items="targets" /></FieldRow>
			<div v-if="!form.target" class="columns">
				<FieldRow label="商品名"><UInput v-model="form.name" required maxlength="200" /></FieldRow>
				<FieldRow label="バリエーション名"><UInput v-model="form.variant" required maxlength="200" /></FieldRow>
			</div>
		</form>
		<template #footer
			><UButton class="ml-auto" @click="sellerRequest = null">キャンセル</UButton
			><UButton icon="i-lucide-arrow-right" variant="solid" type="submit" form="seller-target" :disabled="busy"
				>下書きに追加</UButton
			></template
		>
	</BaseModal>
</template>
