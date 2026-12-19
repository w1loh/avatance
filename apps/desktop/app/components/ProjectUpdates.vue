<script setup lang="ts">
import type { ProjectUpdate } from "~~/shared/types"

const { openProject, selected } = useNav()
const { installRequest } = useRequests()
const { toast } = useNotice()
const updates = shallowRef<ProjectUpdate[] | null>(null)

async function load() {
	updates.value = await api<ProjectUpdate[]>("GET", "/projects/updates").catch((error: Error) => {
		toast(error.message, true)
		return updates.value
	})
}
onMounted(load)
watch(revisionOf(["projects", "library", "indexes"]), load)

const update = ({ projectId, item }: ProjectUpdate) => {
	installRequest.value = updateRequest(projectId, [item])
}
</script>

<template>
	<p v-if="updates && !updates.length" class="empty">更新が必要なプロジェクトはありません。</p>
	<table v-else-if="updates" v-columns="'project-updates'" class="list">
		<thead>
			<tr>
				<th data-width="200">プロジェクト</th>
				<th data-grow>商品</th>
				<th data-width="140">バージョン</th>
				<th data-width="120" />
			</tr>
		</thead>
		<tbody>
			<tr
				v-for="u in updates"
				:key="`${u.projectId}/${u.item.place}/${u.item.packageId}`"
				:class="{ on: selected === u.item.productId }"
				@click="selected = u.item.productId"
			>
				<td>
					<button type="button" class="row-name" @click.stop="openProject(u.projectId)">
						{{ u.projectName }}
					</button>
				</td>
				<td>
					{{ u.item.name
					}}<small v-if="u.item.packageName" class="ml-2 text-muted">{{ u.item.packageName }}</small>
				</td>
				<td class="date">{{ u.item.versions.join(" / ") }} → {{ u.item.newer }}</td>
				<td>
					<UButton
						v-if="isUpdatable(u.item)"
						size="xs"
						icon="i-lucide-circle-arrow-up"
						@click.stop="update(u)"
						>更新</UButton
					>
					<small v-else class="text-muted">{{
						u.item.place === "packages" ? "VCC・ALCOM で更新" : "プロジェクトで確認"
					}}</small>
				</td>
			</tr>
		</tbody>
	</table>
	<p v-else class="empty">読込中…</p>
</template>
