<script setup lang="ts">
const { attempt, tryRead } = useNotice()
const { ask } = useModals()
const usage = ref<{ blobs: number; built: number } | null>(null)
const dir = ref("")
const target = ref("")
const busy = ref(false)

async function load() {
	const [size, place] = await Promise.all([api("GET", "/usage"), api("GET", "/data-dir")])
	usage.value = size
	dir.value = place.path
}
onMounted(() => tryRead(load))

async function move() {
	if (
		!(await ask(
			`素材を ${target.value} に複製し、以後の保存先とします。元の場所のファイルは維持されます。`,
			"複製して変更",
			false,
		))
	)
		return
	busy.value = true
	if ((await attempt(() => api("POST", "/data-dir", { path: target.value }), "保存先を変更しました。")).ok) {
		target.value = ""
		await load()
	}
	busy.value = false
}
</script>

<template>
	<div class="pref">
		<h3>保存先<HelpTip text="素材と商品情報を保存するフォルダです。空き容量の多いドライブに変更可能です。" /></h3>
		<div>
			<p class="note">{{ dir }}</p>
			<p v-if="usage">
				元のファイル {{ formatSize(usage.blobs) }}、Packages 導入用のパッケージ
				{{ formatSize(usage.built) }}
			</p>
			<form class="row" @submit.prevent="move">
				<FolderInput
					v-model="target"
					title="新しい保存先の選択"
					required
					placeholder="D:\Avatance"
					aria-label="新しい保存先"
				/><UButton icon="i-lucide-folder-input" type="submit" :loading="busy" :disabled="busy"
					>保存先を変更</UButton
				>
			</form>
		</div>
	</div>
</template>
