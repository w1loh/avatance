<script setup lang="ts">
import type { ProjectItem, ProjectReference, RemoveResult } from "~~/shared/types"

const props = defineProps<{ projectId: string; item: ProjectItem }>()
const emit = defineEmits<{ close: []; removed: [] }>()
const { attempt, tryRead, toast } = useNotice()
const references = ref<ProjectReference[] | null>(null)
const busy = ref(false)
const query = computed(() => `package=${encodeURIComponent(props.item.packageId)}`)

onMounted(async () => {
	references.value =
		(await tryRead(() => api<ProjectReference[]>("GET", `/projects/${props.projectId}/references?${query.value}`)))
			.value ?? []
})

async function remove() {
	busy.value = true
	const result = await attempt(() =>
		api<RemoveResult>("POST", `/projects/${props.projectId}/remove`, { package: props.item.packageId }),
	)
	busy.value = false
	if (!result.ok) return
	toast(`「${props.item.name}」のファイル${result.value.removed}件を削除しました。`)
	emit("removed")
}
</script>

<template>
	<BaseModal :title="`「${item.name}」を削除`" width="max-w-160" @close="emit('close')">
		<div class="form">
			<dl>
				<dt>バージョン</dt>
				<dd>{{ item.versions.join(" / ") }}</dd>
				<dt>削除するファイル</dt>
				<dd>{{ item.present }}件（{{ formatSize(item.size) }}）</dd>
			</dl>
			<p class="note">
				照合で商品のものと判定したファイルのみを削除します。同じフォルダにある自作のファイルは残します。削除したファイルはアプリの保存先の「backups/projects」に移動します。
			</p>
			<p v-if="!references" class="note">参照を確認しています。</p>
			<template v-else-if="references.length">
				<h3>この商品を参照しているファイル（{{ references.length }}）</h3>
				<p class="problem">削除すると、これらのファイルでは参照が外れます（Missing）。</p>
				<ul class="path-list">
					<li v-for="r in references" :key="r.path">
						<span class="path">{{ r.path }}</span>
						<span class="date">{{ r.count }}か所</span>
					</li>
				</ul>
			</template>
			<p v-else class="note">ほかのファイルからの参照はありません。</p>
			<p v-if="item.duplicate" class="note">Packages にも導入済みです。削除後は Packages の素材が残ります。</p>
		</div>
		<template #footer>
			<UButton @click="emit('close')">キャンセル</UButton>
			<UButton
				class="ml-auto"
				icon="i-lucide-trash-2"
				color="error"
				:loading="busy"
				:disabled="!references"
				@click="remove"
				>削除</UButton
			>
		</template>
	</BaseModal>
</template>
