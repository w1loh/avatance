<script setup lang="ts">
import type { ProjectUse } from "~~/shared/types"

defineProps<{ uses: ProjectUse[]; brief?: boolean }>()
const { openProject } = useNav()
const place = (use: ProjectUse) => (use.place === "packages" ? "Packages" : "Assets")
</script>

<template>
	<ul class="uses">
		<li v-for="(use, i) in uses" :key="i">
			<button type="button" class="row-name" @click="openProject(use.id)">
				<ProjectIcon :kind="use.kind" />{{ use.name }}
			</button>
			<span>{{ use.versions.join(" / ") }}</span>
			<small>{{
				[
					brief ? "" : use.packageName,
					place(use),
					!brief && use.state === "partial" ? "一部のみ" : "",
					formatDate(use.scannedAt),
				]
					.filter(Boolean)
					.join(" / ")
			}}</small>
		</li>
	</ul>
</template>
