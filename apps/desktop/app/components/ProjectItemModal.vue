<script setup lang="ts">
import type { ProjectFile, ProjectItem } from "~~/shared/types"

const props = defineProps<{ projectId: string; item: ProjectItem; missing: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { installRequest } = useRequests()
const { tryRead } = useNotice()
const files = ref<ProjectFile[] | null>(null)
const picked = ref(new Set<string>())

const STATES = { same: "一致", changed: "変更", mixed: "別のバージョン", missing: "不足" } as const
const TONES = { same: "muted", changed: "warn", mixed: "warn", missing: "warn" } as const
const differing = computed(() => files.value?.filter((f) => f.state !== "same") ?? [])
const present = computed(() => files.value?.filter((f) => f.state !== "missing") ?? [])
const revertable = computed(() => !props.item.unowned && !props.item.migrated && !props.missing)
const choosable = (f: ProjectFile) => revertable.value && !!f.guid

onMounted(async () => {
	files.value =
		(
			await tryRead(() =>
				api<ProjectFile[]>(
					"GET",
					`/projects/${props.projectId}/files?package=${encodeURIComponent(props.item.packageId)}`,
				),
			)
		).value ?? []
	picked.value = new Set(differing.value.filter(choosable).map((f) => f.guid))
})

function toggle(guid: string, on: boolean | "indeterminate") {
	const next = new Set(picked.value)
	if (on === true) next.add(guid)
	else next.delete(guid)
	picked.value = next
}
function revert() {
	installRequest.value = reinstallRequest(props.projectId, props.item, [...picked.value])
	emit("close")
}
</script>

<template>
	<BaseModal :title="item.name" width="max-w-160" @close="emit('close')">
		<div class="form">
			<dl>
				<dt>バージョン</dt>
				<dd>{{ item.versions.join(" / ") }}</dd>
				<dt>ファイル</dt>
				<dd>{{ item.present }}件（{{ formatSize(item.size) }}）</dd>
			</dl>
			<p v-if="!files" class="note">読み込んでいます。</p>
			<template v-else>
				<template v-if="differing.length">
					<h3>不足と内容の異なるファイル（{{ differing.length }}）</h3>
					<p class="note">
						「変更」は Unity
						での編集などで内容が変わったファイル、「別のバージョン」はほかのバージョンの内容のファイルです。「不足」は削除されたファイルです。{{
							revertable
								? "選択したファイルを照合したバージョンの内容に戻せます。"
								: item.unowned
									? "手持ちにないバージョンのため、元に戻すことはできません。"
									: ""
						}}
					</p>
					<ul class="path-list">
						<li v-for="f in differing" :key="f.path">
							<UCheckbox
								v-if="choosable(f)"
								:model-value="picked.has(f.guid)"
								:aria-label="f.path"
								@update:model-value="toggle(f.guid, $event)"
							/>
							<span class="path">{{ f.path }}</span>
							<span class="state" :data-tone="TONES[f.state]">{{ STATES[f.state] }}</span>
						</li>
					</ul>
				</template>
				<p v-else class="note">すべてのファイルが照合したバージョンの内容と一致しています。</p>
				<FoldSection :title="`プロジェクトにあるファイル（${present.length}）`">
					<ul class="path-list">
						<li v-for="f in present" :key="f.path">
							<span class="path">{{ f.path }}</span>
							<span class="date">{{ formatSize(f.size) }}</span>
						</li>
					</ul>
				</FoldSection>
			</template>
		</div>
		<template #footer>
			<UButton @click="emit('close')">閉じる</UButton>
			<UButton
				v-if="revertable && differing.length"
				class="ml-auto"
				icon="i-lucide-rotate-ccw"
				variant="solid"
				:disabled="!picked.size"
				@click="revert"
				>選択したファイルを元に戻す</UButton
			>
		</template>
	</BaseModal>
</template>
