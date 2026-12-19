<script setup lang="ts">
const props = defineProps<{ view: LicenseView }>()
const emit = defineEmits<{ close: [] }>()
const { attempt } = useNotice()
const summary = computed(() => {
	const { license, version, origin } = props.view
	const terms = license.version ? `、利用規約のバージョン ${license.version}` : ""
	return `${version ? `${version} の ` : ""}VN3 ライセンス Ver.${license.base}${terms}。${origin}`
})
const openDocument = () => {
	const { document } = props.view.license
	return attempt(() =>
		api("POST", `/files/${document!.sha256}/open`, {
			path: document!.path ?? "",
			package: document!.package,
			action: "open",
		}),
	)
}
</script>

<template>
	<BaseModal title="利用規約" width="max-w-160" @close="emit('close')">
		<p class="note">
			{{ summary }}参考の表示のため、利用の前に必ず本文を確認してください。本文の内容が優先されます。
		</p>
		<LicenseTerms :license="view.license" />
		<template v-if="view.license.document && view.fileName" #footer>
			<UButton icon="i-lucide-file-text" @click="openDocument">本文を開く</UButton>
		</template>
	</BaseModal>
</template>
