<script setup lang="ts">
import type { ProjectItem } from "~~/shared/types"

const props = defineProps<{ projectId: string; item: ProjectItem; missing: boolean }>()
const emit = defineEmits<{ close: []; remove: [] }>()
const { product } = useSync()
const { installRequest } = useRequests()
const { organize } = useProductActions()
const toPackages = computed(() => props.item.place === "assets")
const published = computed(() => !!product(props.item.productId)?.published)
const recommended = computed(() =>
	props.item.placement ? (props.item.placement === "packages") === toPackages.value : null,
)
const enable = () => organize([props.item.productId], { published: true }, "Packages 導入を有効にしました。")
function install() {
	installRequest.value = updateRequest(props.projectId, [props.item])
	emit("close")
}
</script>

<template>
	<BaseModal
		:title="toPackages ? `「${item.name}」を Packages 導入に移す` : `「${item.name}」を Assets 導入に移す`"
		width="max-w-160"
		@close="emit('close')"
	>
		<div class="form">
			<p v-if="recommended === true" class="note">販売者の推奨する導入方法です。</p>
			<p v-else-if="recommended === false" class="note">
				販売者は{{ toPackages ? " Assets 導入" : " Packages 導入" }}を推奨しています。
			</p>
			<p class="note">素材は同じ GUID を使用するため、シーンやプレハブからの参照は移した後も維持されます。</p>
			<template v-if="toPackages">
				<p v-if="item.changed || item.mixed" class="problem">
					内容の異なるファイルが{{ item.changed + item.mixed }}件あります。Packages
					の素材は編集できないため、移すと変更は失われます。
				</p>
				<ol class="steps">
					<li v-if="!item.duplicate">
						<span>商品の「Packages 導入」を有効にしてください。</span>
						<span v-if="published" class="note">有効にしています。</span>
						<UButton v-else size="sm" icon="i-lucide-link" @click="enable">有効にする</UButton>
					</li>
					<li>
						<span>Assets の素材を削除してください。</span>
						<UButton size="sm" icon="i-lucide-trash-2" :disabled="missing" @click="emit('remove')"
							>Assets から削除</UButton
						>
					</li>
					<li v-if="!item.duplicate">
						<span>VCC または ALCOM で、このプロジェクトにパッケージを追加してください。</span>
					</li>
				</ol>
			</template>
			<ol v-else class="steps">
				<li>
					<span>VCC または ALCOM で、このプロジェクトからパッケージを削除してください。</span>
				</li>
				<li v-if="!item.duplicate">
					<span>Assets に導入してください。</span>
					<UButton size="sm" icon="i-lucide-folder-input" :disabled="missing" @click="install"
						>Assets 導入</UButton
					>
				</li>
			</ol>
		</div>
		<template #footer>
			<UButton class="ml-auto" @click="emit('close')">閉じる</UButton>
		</template>
	</BaseModal>
</template>

<style scoped>
.steps {
	display: grid;
	gap: 8px;
	padding-left: 1.5em;
	list-style: decimal;
	li {
		padding-left: 4px;
		& > :not(:first-child) {
			margin-left: 8px;
		}
	}
}
</style>
