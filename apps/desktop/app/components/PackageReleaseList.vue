<script setup lang="ts">
import type { Package, Product, ReleaseFile } from "~~/shared/types"

const props = defineProps<{ pkg: Package; packages: Package[]; product: Product }>()
const packageId = defineModel<string>("packageId", { required: true })
const emit = defineEmits<{ explore: [title: string, files: ReleaseFile[]] }>()
const { removeRelease, restoreRelease } = useReleaseActions()
const active = computed(() => props.pkg.releases.filter((r) => !r.deletedAt))
const removed = computed(() => props.pkg.releases.filter((r) => r.deletedAt))
</script>

<template>
	<section>
		<PackageSelect v-model="packageId" :packages="packages" />
		<ul :key="pkg.id" class="releases">
			<li v-for="(r, i) in active" :key="r.id">
				<PackageReleaseItem
					:release="r"
					:pkg="pkg"
					:product="product"
					:first="!i"
					@explore="(title, files) => emit('explore', title, files)"
				/>
			</li>
		</ul>
		<p v-if="!active.length" class="note">リリースは未登録です。</p>
		<FoldSection v-if="removed.length" :title="`ゴミ箱のリリース（${removed.length}）`">
			<div v-for="r in removed" :key="r.id" class="row">
				<span>{{ releaseTitle(r) }}</span><span class="spacer" /><UButton
					icon="i-lucide-undo-2"
					@click="restoreRelease(r)"
					>復元</UButton
				><UButton icon="i-lucide-trash-2" color="error" @click="removeRelease(r)">完全に削除</UButton>
			</div>
		</FoldSection>
	</section>
</template>
