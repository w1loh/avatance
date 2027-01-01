<script setup lang="ts">
import type { ProjectAvatar } from "~~/shared/types"

const props = defineProps<{ projectId: string; avatars: ProjectAvatar[] }>()
const emit = defineEmits<{ open: [key: string] }>()
const stampOf = ({ key, saved }: ProjectAvatar) => `${saved} ${key}`
const drawn = ref(new Map<string, string | null>())
const lost = ref(new Set<string>())
const isLacking = (avatar: ProjectAvatar) => !avatar.fresh || lost.value.has(avatar.picture!)
const drawing = computed(() => props.avatars.find((a) => isLacking(a) && !drawn.value.has(stampOf(a))))
const pictureOf = (avatar: ProjectAvatar) =>
	drawn.value.get(stampOf(avatar)) ??
	(avatar.picture && !lost.value.has(avatar.picture) ? `/api/thumbnails/${avatar.picture}` : null)

async function keep(avatar: ProjectAvatar, image: string | null) {
	drawn.value.set(stampOf(avatar), image)
	if (!image) return
	const { key, saved } = avatar
	await api("POST", `/projects/${props.projectId}/avatars/picture`, { key, saved, image }).catch(() => {})
}
</script>

<template>
	<section class="avatars" aria-label="アバター">
		<button v-for="avatar in avatars" :key="avatar.key" type="button" @click="emit('open', avatar.key)">
			<AvatarShot
				v-if="avatar === drawing"
				:key="stampOf(avatar)"
				class="picture"
				:project-id="projectId"
				:avatar="avatar"
				@done="keep(avatar, $event)"
			/>
			<img
				v-else-if="pictureOf(avatar)"
				class="picture"
				:src="pictureOf(avatar)!"
				alt=""
				@error="lost.add(avatar.picture!)"
			/>
			<span v-else class="picture blank"><UIcon name="i-lucide-person-standing" /></span>
			<strong>{{ avatar.name }}</strong>
			<small>{{ avatar.active ? "" : "非表示・" }}{{ avatar.scene.split("/").pop() }}</small>
		</button>
	</section>
</template>

<style scoped>
.avatars {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
	gap: 12px;
	margin-block: 12px;
	button {
		display: grid;
		gap: 2px;
		min-width: 0;
		padding: 8px;
		text-align: left;
		border: 1px solid var(--line);
		border-radius: 2px;
		&:hover {
			border-color: var(--muted);
		}
	}
	strong,
	small {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	small {
		color: var(--muted);
	}
}
.picture {
	width: 100%;
	aspect-ratio: 1;
	object-fit: contain;
	overflow: hidden;
}
.blank {
	display: grid;
	place-items: center;
	color: var(--muted);
	font-size: 32px;
}
</style>
