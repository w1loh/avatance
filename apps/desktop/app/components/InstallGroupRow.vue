<script setup lang="ts">
import { type InstallGroup, releaseOf, releaseSources, sourceKey } from "~/composables/useInstallSelection"
import type { UnitySource } from "~/utils/releases"

const props = defineProps<{ group: InstallGroup; off: Set<string>; busy: boolean }>()
const emit = defineEmits<{
	toggle: [sources: UnitySource[], value: boolean | "indeterminate"]
	release: [id: string]
	remove: []
}>()
const release = computed(() => releaseOf(props.group))
const sources = computed(() => releaseSources(release.value))
const releases = computed(() => props.group.releases.map((r) => ({ label: r.label, value: r.id })))
const isOn = (s: UnitySource) => !props.off.has(sourceKey(props.group, s))
const all = computed<boolean | "indeterminate">(() => {
	const on = sources.value.filter(isOn).length
	return on === sources.value.length ? true : on ? "indeterminate" : false
})
const releaseId = computed({
	get: () => props.group.releaseId,
	set: (id) => emit("release", id),
})
</script>

<template>
	<li>
		<div>
			<UCheckbox
				v-if="sources.length"
				:model-value="all"
				:aria-label="group.name"
				:disabled="busy"
				@update:model-value="emit('toggle', sources, $event)"
			/>
			<strong class="file-name">{{ group.name }}</strong>
			<SelectField
				v-if="group.releases.length > 1"
				v-model="releaseId"
				size="xs"
				class="w-32 shrink-0"
				:items="releases"
				:aria-label="`${group.name} のバージョン`"
			/>
			<small v-else>{{ release?.label }}</small>
			<UButton
				size="xs"
				variant="ghost"
				icon="i-lucide-x"
				class="text-muted"
				:aria-label="`${group.name} を除外`"
				:disabled="busy"
				@click="emit('remove')"
			/>
		</div>
		<ul v-if="sources.length">
			<li v-for="src in sources" :key="src.value">
				<div>
					<UCheckbox
						:model-value="isOn(src)"
						:label="src.label"
						:disabled="busy"
						@update:model-value="emit('toggle', [src], $event)"
					/>
				</div>
			</li>
		</ul>
		<p v-else class="note">
			{{ group.loaded ? "導入可能な unitypackage がありません。" : "読み込み中" }}
		</p>
	</li>
</template>
