<script setup lang="ts">
import type { Package, Product } from "~~/shared/types"
import type { Tone } from "~/types"

const props = defineProps<{ pkg: Package; product: Product; takes: boolean; hints: string[]; many: boolean }>()
const emit = defineEmits<{ versions: [] }>()
const { selected } = useNav()
const { attempt } = useNotice()
const patch = (change: Record<string, unknown>) => attempt(() => api("PATCH", `/packages/${props.pkg.id}`, change))
const latest = computed(() => props.pkg.releases.find((r) => r.state === "finalized" && !r.deletedAt))
const license = computed(() => (latest.value ? releaseLicense(latest.value) : null))
const editable = computed(() => !props.pkg.shared && !props.pkg.migratedTo)
const status = computed((): { text: string; tone: Tone } | null => {
	if (props.pkg.migratedTo) return { text: "移行済み", tone: "muted" }
	if (props.pkg.shared) return { text: "共有", tone: "muted" }
	if (latest.value?.builtError) return { text: "Packages 導入不可", tone: "muted" }
	if (props.product.published && !props.pkg.published) return { text: "VCC・ALCOM に非掲載", tone: "muted" }
	return null
})
</script>

<template>
	<li :class="{ compact: !editable }">
		<div class="row">
			<DraftInput
				variant="ghost"
				:value="pkg.name"
				aria-label="パッケージ名"
				maxlength="200"
				@change="patch({ name: $event })"
			/><span v-if="status" class="state" :data-tone="status.tone">{{ status.text }}</span>
		</div>
		<p class="note">
			{{
				latest
					? `最新 ${releaseTitle(latest)}・${formatDate(latest.finalizedAt ?? latest.createdAt)}`
					: "確定済みのリリースはありません。"
			}}
		</p>
		<p v-if="pkg.shared" class="note">
			複数のパッケージが使用する共通ファイルです。必要とするパッケージの導入時に自動で追加されます。
		</p>
		<p v-if="pkg.migratedTo" class="note">配布インデックスの商品へ移行済みです。</p>
		<template v-if="editable">
			<PackageAvatars
				v-if="takes"
				:avatars="pkg.avatars"
				:tip="AVATAR_TIP"
				:hints
				@change="patch({ avatars: $event })"
			/>
			<div v-if="many || !pkg.published" class="checks">
				<CheckField
					:model-value="pkg.published"
					label="VCC・ALCOM に表示"
					tip="このパッケージを VCC・ALCOM に表示するかどうかです。商品全体の「Packages 導入」も有効な場合に表示されます。"
					@update:model-value="patch({ published: $event })"
				/>
			</div>
		</template>
		<div class="row">
			<UButton icon="i-lucide-history" @click="emit('versions')">バージョン</UButton>
			<LicenseButton :view="license" label="利用規約" />
			<UButton v-if="pkg.migratedTo" icon="i-lucide-arrow-right" @click="selected = pkg.migratedTo"
				>移行先を表示</UButton
			>
		</div>
	</li>
</template>
