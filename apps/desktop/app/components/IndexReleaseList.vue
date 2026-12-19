<script setup lang="ts">
import type { IndexRelease, IndexSource, ReleaseFile } from "~~/shared/types"

const props = defineProps<{ index: IndexSource; productId: string }>()
const emit = defineEmits<{ explore: [title: string, files: ReleaseFile[]] }>()
const latest = computed(() => props.index.releases.find((r) => !r.removed && !r.blocked))
const placeable = (r: IndexRelease) => r.contents.some((f) => f.kind === "unity")
const toAssets = (r: IndexRelease) => !r.alcom || r.placement === "assets"
const rows = computed(() =>
	props.index.releases.map((r) => ({
		release: r,
		deps: Object.keys(r.manifest.vpmDependencies ?? {}),
		state: r.blocked ? "停止中" : r.removed ? "配布終了" : r.ready ? "取得済み" : "未取得",
		request: releaseInstallRequest(props.productId, r.version),
		license: indexLicense(r),
		primary: r === latest.value && toAssets(r),
	})),
)
const guide = computed(() => {
	const r = latest.value
	if (!r) return ""
	if (!toAssets(r))
		return r.placement === "packages" ? "販売者は Packages 導入を推奨しています。Assets 導入も可能です。" : ""
	if (r.ready && !placeable(r)) return "unitypackage を含まないため、ファイルの取得と保管のみ可能です。"
	return r.alcom
		? "販売者は Assets 導入を推奨しています。ファイルの取得後に「Assets 導入」を押してください。Packages 導入も可能です。"
		: "Packages 導入不可の素材です。ファイルの取得後に「Assets 導入」を押してください。"
})
</script>

<template>
	<section>
		<p v-if="index.error" class="problem">{{ index.error }}</p>
		<p v-if="guide" class="note">{{ guide }}</p>
		<ul class="releases">
			<li v-for="{ release: r, deps, state, request, primary, license } in rows" :key="r.version">
				<div class="row">
					<strong>{{ r.version }}</strong><span class="spacer" /><span
						v-if="r.placement"
						class="badge"
						:data-placement="r.placement"
						>{{ PLACEMENT_LABELS[r.placement] }}</span
					><span class="state">{{ state }}</span>
				</div>
				<p v-if="r.blocked" class="problem">{{ r.blocked }}</p>
				<template v-else>
					<p v-if="r.manifest.description" class="note">{{ r.manifest.description }}</p>
					<p v-if="toAssets(r) && deps.length" class="note">必要なパッケージ: {{ deps.join("、") }}</p>
					<AssetsInstallButton
						v-if="placeable(r)"
						block
						:request="request"
						:variant="primary ? 'solid' : 'outline'"
					/>
					<div v-if="r.ready || !r.removed" class="row">
						<FetchButton v-if="!r.ready" :package-id="index.packageId" :release="r" />
						<UButton
							v-if="r.ready"
							class="flex-1 justify-center"
							icon="i-lucide-folder-tree"
							@click="emit('explore', r.version, r.contents)"
							>ファイル構成</UButton
						>
						<LicenseButton v-if="r.ready || license" :view="license" />
					</div>
				</template>
			</li>
		</ul>
	</section>
</template>
