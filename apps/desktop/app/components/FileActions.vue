<script setup lang="ts">
import { IMPORTABLE } from "~~/shared/types"
import type { FileAction, FileNode } from "~/composables/useFileTree"

const props = defineProps<{ node: FileNode; folder: string; busy: string }>()
const emit = defineEmits<{ act: [action: FileAction] }>()

const external = computed(() => props.node.pack === null)
const info = computed(
	() =>
		props.node.source !== undefined &&
		props.node.file.inspection.unityPackages.some((p) => p.path === props.node.source),
)
const isZip = computed(() => isRootNode(props.node) && props.node.file.inspection.type === "zip")
const importable = computed(() => !props.node.nested && IMPORTABLE.test(props.node.name))
const openable = computed(() => isOpenable(props.node))
const importTip = computed(() =>
	external.value
		? `選択したファイルのみを、Unity で開いているプロジェクトの「Assets/Avatance/${props.folder}」に導入します。`
		: "選択したファイルのみを unitypackage で指定された場所に導入します。参照先の素材は含まれません。",
)
const rawUrl = computed(() => `/api/files/${props.node.file.hash}/raw?path=${encodeURIComponent(props.node.path)}`)
</script>

<template>
	<div class="operations" role="group" aria-label="操作">
		<UTooltip v-if="importable" :text="importTip"
			><UButton
				icon="i-lucide-cuboid"
				variant="solid"
				:loading="busy === 'import'"
				:disabled="!!busy"
				@click="emit('act', 'import')"
				>このファイルを Unity に導入</UButton
			></UTooltip
		>
		<p v-else-if="!external" class="note">
			unitypackage の内部のファイルです。この形式の個別の導入には非対応です。
		</p>
		<template v-if="external">
			<UTooltip
				v-if="info"
				text="Unity で開いているプロジェクトに通常の unitypackage として導入します。事前に導入先のプロジェクトを開いてください。VCC・ALCOM での管理対象にはなりません。"
				><UButton
					icon="i-lucide-cuboid"
					variant="solid"
					:loading="busy === 'unity'"
					:disabled="!!busy"
					@click="emit('act', 'unity')"
					>Unity に導入</UButton
				></UTooltip
			>
			<UTooltip
				v-if="openable"
				text="Windows で設定したアプリで複製したファイルを開きます。編集内容は元のファイルに反映されません。"
				><UButton
					icon="i-lucide-external-link"
					:loading="busy === 'open'"
					:disabled="!!busy"
					@click="emit('act', 'open')"
					>開く</UButton
				></UTooltip
			>
			<UTooltip
				v-if="node.nested || isZip"
				text="展開した複製を Explorer で開きます。複製はアプリの次回起動時に削除します。"
				><UButton
					icon="i-lucide-folder-open"
					:loading="busy === 'expand'"
					:disabled="!!busy"
					@click="emit('act', 'expand')"
					>{{ isZip ? "展開して Explorer で開く" : "Explorer で開く" }}</UButton
				></UTooltip
			>
			<UTooltip
				v-if="!node.nested"
				text="複製したファイルを Explorer で選択します。複製はアプリの次回起動時に削除します。"
				><UButton
					icon="i-lucide-folder-search"
					:loading="busy === 'reveal'"
					:disabled="!!busy"
					@click="emit('act', 'reveal')"
					>Explorer で表示</UButton
				></UTooltip
			>
			<UTooltip v-if="!node.nested" text="ダウンロードフォルダなどに保存します。"
				><UButton icon="i-lucide-download" :href="rawUrl" external download>書き出し</UButton></UTooltip
			>
		</template>
		<CopyButton :text="node.path || node.name" :label="isRootNode(node) ? '名前をコピー' : 'パスをコピー'">{{
			isRootNode(node) ? "名前をコピー" : "パスをコピー"
		}}</CopyButton>
	</div>
</template>
