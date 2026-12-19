<script setup lang="ts">
import type { SellerVersion } from "~~/shared/types"

defineProps<{ versions: SellerVersion[] }>()
const { act } = useSeller()
const { ask } = useModals()

async function withdraw(version: SellerVersion) {
	const withdrawn = version.state === "published"
	if (
		withdrawn &&
		!(await ask(
			`${version.version} の配布を終了します。書き出しと公開の後、未導入の購入者は使用不可になります。導入済みの購入者の環境からは削除されません。`,
			"配布を終了",
		))
	)
		return
	await act(
		() => api("POST", `/seller/versions/${version.id}/withdraw`, { withdrawn }),
		"変更しました。反映には書き出しが必要です。",
	)
}
</script>

<template>
	<section>
		<h3>公開用のバージョン</h3>
		<ul class="seller-versions">
			<li v-for="v in versions" :key="v.id">
				<strong>{{ v.version }}</strong><small v-if="v.publishedAt">{{ formatDate(v.publishedAt) }}</small
				><span class="spacer" /><span v-if="v.unlinked" class="state" data-tone="muted">Packages 導入不可</span
				><span v-else-if="v.placement" class="badge" :data-placement="v.placement">{{
					PLACEMENT_LABELS[v.placement]
				}}</span
				><span v-if="v.state === 'withdrawn'" class="state">配布終了</span
				><LicenseButton v-if="v.license" :view="sellerLicense(v)" /><UButton size="xs" @click="withdraw(v)">{{
					v.state === "withdrawn" ? "配布を再開" : "配布を終了"
				}}</UButton>
				<p v-if="v.description" class="note">{{ v.description }}</p>
			</li>
		</ul>
	</section>
</template>
