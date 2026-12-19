<script setup lang="ts">
import type { SellerVersion } from "~~/shared/types"

const props = defineProps<{ draft: SellerVersion }>()
const { act } = useSeller()
const { ask } = useModals()
const view = computed(() => sellerLicense(props.draft))
const url = computed(() => `/seller/versions/${props.draft.id}/license`)
const load = (file: File | undefined) => file && act(() => api("POST", url.value, file), "利用規約を読み込みました。")
const manual = computed(() => !!view.value && !view.value.license.document)
async function undo() {
	if (
		!(await ask(
			"手動で読み込んだ利用規約を取り消します。ZIP の PDF か前のバージョンの内容があれば、その内容に戻ります。",
			"取り消す",
		))
	)
		return
	await act(() => api("DELETE", url.value), "取り消しました。")
}
</script>

<template>
	<div class="form">
		<p class="note">
			{{
				view
					? `VN3 ライセンス Ver.${view.license.base}。${view.origin}`
					: "ZIP に VN3 ライセンスの PDF が含まれている場合は自動で読み込みます。前のバージョンの記載も引き継ぎます。"
			}}
		</p>
		<div class="actions">
			<LicenseButton v-if="view" :view label="内容を表示" />
			<FileButton accept=".pdf,application/pdf" single @choose="load($event[0])">PDF から読み込む</FileButton>
			<UButton v-if="manual" variant="ghost" @click="undo">読み込みを取り消す</UButton>
		</div>
	</div>
</template>
