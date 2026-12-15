<script setup lang="ts">
import type { ReleaseFile, UnityPackageInfo } from "~~/shared/types"

const LIMIT = 6
const { files } = defineProps<{ files: ReleaseFile[] }>()
const full = reactive(new Set<string>())

const rows = computed(() =>
	files.map((file) => {
		const packages = file.inspection.unityPackages
		const leaf = (path: string) => path.slice(path.lastIndexOf("/") + 1)
		const label = ({ path }: UnityPackageInfo) => {
			if (packages.filter((p) => leaf(p.path) === leaf(path)).length < 2) return leaf(path)
			return path.split("/").slice(-2).join("/")
		}
		const nested = packages
			.filter((p) => p.path)
			.map((p) => ({ ...p, label: label(p).replace(/\.unitypackage$/i, "") }))
			.sort((a, b) => a.label.localeCompare(b.label, "ja", { numeric: true }))
		return {
			file,
			direct: packages.some((p) => !p.path),
			nested,
			shown: full.has(file.hash) ? nested : nested.slice(0, LIMIT),
		}
	}),
)
</script>

<template>
	<ul class="files">
		<li v-for="{ file, direct, nested, shown } in rows" :key="file.hash">
			<div>
				<UIcon
					:name="
						direct
							? 'i-lucide-package'
							: file.inspection.type === 'zip'
								? 'i-lucide-file-archive'
								: 'i-lucide-file'
					"
				/>
				<span class="file-name">{{ file.name }}</span><small>{{ formatSize(file.size) }}</small>
			</div>
			<ul v-if="nested.length">
				<li v-for="p in shown" :key="p.path">
					<div>
						<UIcon name="i-lucide-package" />
						<span class="file-name" :title="p.path">{{ p.label }}</span>
					</div>
				</li>
				<li v-if="nested.length > shown.length">
					<UButton variant="link" class="text-muted" @click="full.add(file.hash)"
						>他{{ nested.length - shown.length }}件を表示</UButton
					>
				</li>
			</ul>
		</li>
	</ul>
</template>
