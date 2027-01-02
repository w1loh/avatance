<script setup lang="ts">
import type { Portrait, ProjectAvatar } from "~~/shared/types"
import { countLabel, rankOf } from "~/utils/stats"

const props = defineProps<{ projectId: string; avatars: ProjectAvatar[] }>()
const emit = defineEmits<{ open: [key: string] }>()
const stampOf = ({ key, saved }: ProjectAvatar) => `${saved} ${key}`
const drawn = ref(new Map<string, string | null>())
const lost = ref(new Set<string>())
const isLacking = (avatar: ProjectAvatar) => !avatar.fresh || lost.value.has(avatar.picture!)
const drawing = computed(() => props.avatars.find((a) => isLacking(a) && !drawn.value.has(stampOf(a))))
const pictureOf = (avatar: ProjectAvatar) =>
	drawn.value.get(stampOf(avatar)) ?? (lost.value.has(avatar.picture!) ? null : thumbUrl(avatar.picture))

function keep(avatar: ProjectAvatar, portrait: Portrait | null) {
	drawn.value.set(stampOf(avatar), portrait?.image ?? null)
	if (portrait) savePortrait(props.projectId, avatar, portrait)
}
</script>

<template>
	<section aria-label="アバター">
		<SideScroll class="avatars">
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
				<template v-if="avatar.load">
					<small
						><RankMark
							v-if="!avatar.load.missing"
							:rank="rankOf('triangles', 'pc', avatar.load.triangles)"
						/>
						{{ countLabel(avatar.load.triangles, avatar.load.missing) }}ポリゴン</small
					>
					<small>同期 {{ countLabel(avatar.load.bits, avatar.load.dynamic) }}ビット</small>
				</template>
			</button>
		</SideScroll>
	</section>
</template>

<style scoped>
.avatars :deep(.side-scroll-body > div) {
	gap: 12px;
	align-items: stretch;
}
.avatars {
	margin-top: 16px;
	button {
		display: grid;
		flex: none;
		gap: 2px;
		width: 168px;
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
