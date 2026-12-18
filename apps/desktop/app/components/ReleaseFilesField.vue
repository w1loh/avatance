<script setup lang="ts">
defineProps<{ busy: boolean }>()
const { state } = useSync()
const { takeCards, upload } = useIntake()
const { form, fresh, vpm, addFile } = injectReleaseForm()

const unused = computed(() => state.value!.inbox.filter((f) => !form.files.some((row) => row.hash === f.hash)))
const picks = computed(() => unused.value.map((f) => ({ label: f.name, onSelect: () => addFile(f.hash) })))
const scripts = computed(() =>
	form.files
		.filter(
			(f) =>
				f.kind === "unity" &&
				!f.inspection.vpm &&
				f.inspection.unityPackages.some((p) => p.hasScripts && f.entries.includes(p.path)),
		)
		.map((f) => f.name),
)

async function choose(files: File[]) {
	const { all, fresh: added } = await upload(await takeCards(files))
	added.forEach((hash) => fresh.add(hash))
	all.forEach((f) => addFile(f.hash))
}
</script>

<template>
	<fieldset :disabled="busy">
		<legend>
			対象ファイル<HelpTip
				text="このバージョンを構成するファイルです。本体とテクスチャ（Materials）のように複数ある場合はすべて追加してください。Packages 導入では1つにまとめて導入します。「Unity に導入」はプロジェクトに追加するファイル、「保管のみ」は PSD など保存だけを行うファイルです。"
			/>
		</legend>
		<div class="dropzone">
			<ReleaseTargets v-model="form.files" />
			<div class="row">
				<UIcon name="i-lucide-file-down" class="drop-icon" /><span class="note"
					>ファイルをここにドロップ、または</span
				>
				<UDropdownMenu :items="picks" :ui="{ content: 'max-h-80 max-w-120' }"
					><UButton icon="i-lucide-inbox" trailing-icon="i-lucide-chevron-down" :disabled="!unused.length"
						>未整理から追加（{{ unused.length }}）</UButton
					></UDropdownMenu
				>
				<FileButton @choose="choose" />
			</div>
		</div>
		<p v-if="vpm" class="note">
			VPM 形式の ZIP（{{ vpm.name }}）です。Unity 上で動作するプログラムを含む場合があります。
		</p>
		<p v-if="scripts.length" class="note">
			プログラムを含む素材です（{{ scripts.join("、") }}）。Packages 導入の可否は確定時に検査します。
		</p>
	</fieldset>
</template>
