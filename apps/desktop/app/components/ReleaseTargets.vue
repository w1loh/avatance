<script setup lang="ts">
import type { ReleaseRow } from "~/types"

const files = defineModel<ReleaseRow[]>({ required: true })
const roles = [
	{ label: "Unity に導入", value: "unity" as const },
	{ label: "保管のみ", value: "archive" as const },
]
</script>

<template>
	<ul v-if="files.length" class="targets">
		<li v-for="f in files" :key="f.hash">
			<div class="row">
				<span class="file-name">{{ f.name }}</span><small>{{ formatSize(f.size) }}</small>
				<SelectField v-model="f.kind" class="w-34 flex-none" :items="roles" :aria-label="`${f.name} の種類`" />
				<UButton
					icon="i-lucide-x"
					variant="ghost"
					class="text-muted"
					:aria-label="`${f.name} を除外`"
					@click="files = files.filter((row) => row !== f)"
				/>
			</div>
			<p v-if="f.inspection.error" class="problem">{{ f.inspection.error }}</p>
			<div v-if="f.kind === 'unity' && f.inspection.unityPackages.length > 1" class="checks">
				<UCheckbox
					v-for="u in f.inspection.unityPackages"
					:key="u.path"
					:model-value="f.entries.includes(u.path)"
					@update:model-value="
						f.entries = $event ? [...f.entries, u.path] : f.entries.filter((path) => path !== u.path)
					"
					><template #label
						>{{ u.path }}
						<small>{{ u.assets }}項目{{ u.hasScripts ? "・プログラムあり" : "" }}</small></template
					></UCheckbox
				>
			</div>
			<p
				v-else-if="
					f.kind === 'unity' && !f.inspection.vpm && !f.inspection.unityPackages.length && !f.inspection.error
				"
				class="problem"
			>
				unitypackage がありません。「保管のみ」を選択してください。
			</p>
		</li>
	</ul>
</template>
