<script setup lang="ts">
import type { SellerItem } from "~~/shared/types"

const props = defineProps<{ item: Pick<SellerItem, "id" | "license"> }>()
const { act } = useSeller()
const { ask } = useModals()
const origin = computed(() => {
	const license = props.item.license
	if (!license) return ""
	const version = license.version ? `、利用規約のバージョン ${license.version}` : ""
	const from = license.document ? `「${license.document.path.split("/").pop()}」から自動で` : "PDF から"
	return `VN3 ライセンス Ver.${license.base}${version}。${from}読み込みました。`
})
const load = (file: File | undefined) =>
	file && act(() => api("POST", `/seller/items/${props.item.id}/license`, file), "利用規約を読み込みました。")
async function remove() {
	if (!(await ask("利用規約の記載を削除します。次の書き出しから配布インデックスに含めません。", "削除"))) return
	await act(() => api("DELETE", `/seller/items/${props.item.id}/license`), "削除しました。")
}
</script>

<template>
	<div class="form">
		<template v-if="item.license">
			<p class="note">{{ origin }}</p>
			<FoldSection title="内容を表示"><LicenseTerms :license="item.license" /></FoldSection>
		</template>
		<p v-else class="note">
			BOOTH に登録する ZIP に VN3 ライセンスの PDF が含まれている場合は、バージョンの追加時に自動で読み込みます。
		</p>
		<div class="actions">
			<FileButton accept=".pdf,application/pdf" single @choose="load($event[0])">PDF から読み込む</FileButton>
			<UButton v-if="item.license" variant="ghost" color="error" @click="remove">削除</UButton>
		</div>
	</div>
</template>
