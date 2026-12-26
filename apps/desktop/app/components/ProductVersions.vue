<script setup lang="ts">
import type { ReleaseFile } from "~~/shared/types"
import type { ProductDetail } from "~/types"

const props = defineProps<{ detail: ProductDetail }>()
const packageId = defineModel<string>("packageId", { required: true })
const { state } = useSync()
const { check } = useProductActions()
const explored = shallowRef<{ title: string; files: ReleaseFile[] } | null>(null)
const id = computed(() => props.detail.product.id)
const pkg = computed(() => props.detail.packages.find((p) => p.id === packageId.value))
const installed = computed(() => props.detail.projects.filter((p) => !p.migrated))
const outdated = computed(() => props.detail.projects.filter((p) => p.migrated))
const unlinked = computed(() => props.detail.index?.releases.find((r) => !r.removed && !r.blocked)?.alcom === false)
const conflicts = computed(() => state.value!.conflicts.filter((c) => c.productId === id.value && !c.confirmed))
const checkedAt = computed(() => formatDate(props.detail.product.checkedAt) || "未確認")
const explore = (title: string, files: ReleaseFile[]) => {
	explored.value = { title, files }
}
</script>

<template>
	<section v-if="detail.product.kind === 'manual'">
		<div class="row check-row">
			<span
				>最終確認日: {{ checkedAt
				}}<HelpTip
					text="更新の有無は商品ページで目視により確認してください。「ページを開いて確認」を押すと、商品ページをブラウザに表示し、本日を最終確認日として記録します。複数の商品は「更新の確認」で一括確認が可能です。" /></span
			><span class="spacer" /><UButton
				:icon="detail.product.url ? 'i-lucide-external-link' : 'i-lucide-check'"
				@click="check([id], !!detail.product.url)"
				>{{ detail.product.url ? "ページを開いて確認" : "確認済みにする" }}</UButton
			>
		</div>
	</section>
	<section v-if="conflicts.length">
		<p v-for="c in conflicts" :key="`${c.vpmName} ${c.repository.key}`" class="problem">
			同名のパッケージ（{{ c.vpmName }} {{ c.repository.version }}）が VCC・ALCOM のリポジトリ「{{
				c.repository.name
			}}」にあります。VCC・ALCOM での更新前に配布元を確認してください。
		</p>
	</section>
	<IndexReleaseList v-if="detail.index" :index="detail.index" :product-id="id" @explore="explore" />
	<MigrationNotice v-if="outdated.length" :uses="outdated" :unlinked="unlinked" :name="detail.product.name" />
	<section v-if="installed.length">
		<FoldSection
			:title="`導入先（${installed.length}）`"
			tip="「Unity プロジェクト」で照合済みのプロジェクトのうち、この商品を導入しているものです。内容は前回の照合時のものです。"
		>
			<ProjectUses :uses="installed" />
		</FoldSection>
	</section>
	<PackageReleaseList
		v-if="pkg"
		v-model:package-id="packageId"
		:pkg="pkg"
		:packages="detail.packages"
		:product="detail.product"
		@explore="explore"
	/>
	<p v-else-if="!detail.index" class="empty small px-4.5">リリースは未登録です。</p>
	<FileExplorer
		v-if="explored"
		:title="explored.title"
		:folder="detail.product.name"
		:files="explored.files"
		@close="explored = null"
	/>
</template>
