<script setup lang="ts">
import type { AlcomOverview } from "~~/shared/types"
import type { ProductDetail } from "~/types"

const { state } = useSync()
const { registeredId, installRequest } = useRequests()
const { attempt } = useNotice()
const { data } = useLive(
	() =>
		Promise.all([
			api<ProductDetail>("GET", `/products/${registeredId.value}`),
			api<AlcomOverview>("GET", "/alcom"),
		]),
	{ domains: ["library", "indexes"], key: () => registeredId.value },
)
const detail = computed(() => data.value?.[0] ?? null)
const alcom = computed(() => data.value?.[1] ?? null)
const index = computed(() => detail.value?.index)
const release = computed(() => index.value?.releases.find((r) => !r.removed && !r.blocked))
const viaAlcom = computed(() => release.value?.alcom && release.value.placement !== "assets")
const recommended = computed(() => {
	const placement = release.value?.placement
	if (placement === "packages") return "販売者は Packages 導入を推奨しています。"
	if (placement === "assets")
		return "販売者は Assets 導入を推奨しています。商品の詳細の「Packages 導入」を有効にすると、Packages 導入も可能です。"
	return ""
})
const placeable = computed(() => !release.value?.ready || release.value.contents.some((f) => f.kind === "unity"))
const name = computed(
	() => alcom.value?.packages.find((p) => p.id === index.value?.packageId)?.displayName ?? detail.value?.product.name,
)

const close = () => {
	registeredId.value = null
}
function install() {
	installRequest.value = releaseInstallRequest(registeredId.value!, release.value!.version)
	close()
}
</script>

<template>
	<BaseModal v-if="detail && alcom" title="登録の完了" width="max-w-150" @close="close">
		<p>
			「{{ detail.product.name }}」を登録しました。{{
				release
					? "プロジェクトへの導入には次の作業が必要です。"
					: "公開中のバージョンはありません。公開後に通知します。"
			}}
		</p>
		<template v-if="release && index">
			<p v-if="recommended" class="note">{{ recommended }}</p>
			<ol v-if="viaAlcom" class="tasks">
				<li v-if="!alcom.fetchedAt">
					<div class="row">
						<strong>VCC・ALCOM に Avatance を追加</strong><span class="spacer" /><UButton
							icon="i-lucide-link"
							variant="solid"
							@click="attempt(() => api('POST', '/alcom', {}))"
							>VCC・ALCOM に追加</UButton
						>
					</div>
					<p class="note">VCC または ALCOM の確認画面で追加を確定してください。初回のみの作業です。</p>
				</li>
				<li>
					<div class="row">
						<strong>Packages 導入</strong
						><span v-if="release.placement === 'packages'" class="badge" data-placement="packages"
							>販売者の推奨</span
						>
					</div>
					<p class="note">
						VCC または ALCOM でプロジェクトを開き、「{{ name }}」を追加してください。素材はプロジェクトの
						Packages に入ります。{{
							release.ready
								? "商品のファイルは取得済みです。"
								: "商品のファイルは追加時に BOOTH から取得します。"
						}}
					</p>
				</li>
			</ol>
			<ol v-else class="tasks">
				<li>
					<div class="row">
						<strong>商品のファイルの取得</strong><span class="spacer" /><FetchButton
							:package-id="index.packageId"
							:release="release"
							:variant="release.ready ? 'outline' : 'solid'"
						/>
					</div>
					<p class="note">ブラウザで BOOTH のダウンロードを開きます。BOOTH へのログインが必要です。</p>
				</li>
				<li v-if="placeable">
					<div class="row">
						<strong>Assets 導入</strong
						><span v-if="release.placement === 'assets'" class="badge" data-placement="assets"
							>販売者の推奨</span
						><span class="spacer" /><UButton
							icon="i-lucide-folder-input"
							:variant="release.ready ? 'solid' : 'outline'"
							:disabled="!release.ready"
							@click="install"
							>導入</UButton
						>
					</div>
					<p class="note">
						{{
							release.alcom
								? "Avatance で Unity プロジェクトの Assets に直接導入します。"
								: "Packages 導入不可の素材のため、Avatance で Unity プロジェクトの Assets に直接導入します。"
						}}
					</p>
				</li>
				<li v-else>
					<strong>ファイルの使用</strong>
					<p class="note">
						unitypackage
						を含まないため、プロジェクトへの導入の対象外です。商品の「バージョン」にある「ファイル構成」で内容を表示します。
					</p>
				</li>
			</ol>
			<div v-if="viaAlcom && !release.ready" class="row">
				<p class="note">商品のファイルは事前の取得も可能です。</p>
				<span class="spacer" /><FetchButton :package-id="index.packageId" :release="release" />
			</div>
			<p v-if="!release.ready && !state!.extension" class="note">
				拡張が未接続のため、ダウンロードしたファイルを Avatance の画面にドロップしてください。
			</p>
		</template>
		<template #footer><UButton class="ml-auto" @click="close">閉じる</UButton></template>
	</BaseModal>
</template>
