<script setup lang="ts">
import type { IndexSource } from "~~/shared/types"

const props = defineProps<{ index: IndexSource; takes: boolean; avatars: string[]; hints: string[] }>()
const emit = defineEmits<{ versions: []; avatars: [avatars: string[]] }>()
const latest = computed(() => props.index.releases.find((r) => !r.removed && !r.blocked))
const license = computed(() => (latest.value ? indexLicense(latest.value) : null))
</script>

<template>
	<li>
		<div class="row">
			<strong>{{ index.name }}</strong>
		</div>
		<p class="note">{{ latest ? `最新 ${latest.version}` : "配布中のバージョンはありません。" }}</p>
		<PackageAvatars v-if="takes" :avatars :tip="AVATAR_INDEX_TIP" :hints @change="emit('avatars', $event)" />
		<div class="row">
			<UButton icon="i-lucide-history" @click="emit('versions')">バージョン</UButton>
			<LicenseButton :view="license" label="利用規約" />
		</div>
	</li>
</template>
