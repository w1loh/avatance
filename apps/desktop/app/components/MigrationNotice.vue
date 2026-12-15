<script setup lang="ts">
import type { ProjectUse } from "~~/shared/types"

const props = defineProps<{ uses: ProjectUse[]; unlinked: boolean; name: string }>()
const count = computed(() => new Set(props.uses.map((p) => p.id)).size)
const inPackages = computed(() => props.uses.some((p) => p.place === "packages"))
const inAssets = computed(() => props.uses.some((p) => p.place === "assets"))
</script>

<template>
	<section>
		<p>移行前の素材を導入済みのプロジェクトが{{ count }}件あります。</p>
		<ProjectUses :uses="uses" brief />
		<p class="note">
			現状のままでも使用可能です。入れ替える場合は事前にプロジェクトのバックアップを作成してください。
		</p>
		<p v-if="!unlinked && inPackages" class="note">
			Packages: VCC・ALCOM でプロジェクトに「{{
				name
			}}」を追加してください。移行前のパッケージは変更内容の確認画面に削除対象として表示されます。
		</p>
		<p v-if="unlinked" class="note">Assets: 「Assets 導入」で移行前の素材を上書き可能です。</p>
		<p v-else-if="inAssets" class="note">
			Assets: 移行前の素材を Unity で削除してから、VCC・ALCOM
			で追加してください。両方を残すと、素材が重複します。素材に加えた変更は失われます。
		</p>
	</section>
</template>
