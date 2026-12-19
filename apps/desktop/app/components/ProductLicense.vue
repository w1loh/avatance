<script setup lang="ts">
import type { ProductLicense } from "~~/shared/types"

const props = defineProps<{ license: ProductLicense }>()
const { attempt } = useNotice()
const origin = computed(() =>
	props.license.source === "seller"
		? "販売者が配布インデックスで示した内容です。"
		: `「${props.license.fileName}」に同梱の PDF から読み取った内容です。`,
)
const openDocument = () =>
	attempt(() =>
		api("POST", `/files/${props.license.document!.sha256}/open`, {
			path: props.license.document!.path,
			action: "open",
		}),
	)
</script>

<template>
	<section>
		<FoldSection :title="`利用規約（VN3 ライセンス Ver.${license.base}）`">
			<p class="note">
				{{ origin }}参考の表示のため、利用の前に必ず本文を確認してください。本文の内容が優先されます。
			</p>
			<LicenseTerms :license />
			<div v-if="license.document && license.fileName" class="row">
				<UButton icon="i-lucide-file-text" @click="openDocument">本文を開く</UButton>
			</div>
		</FoldSection>
	</section>
</template>
