<script setup lang="ts">
const { state } = useSync()
const { settingsTab } = useNav()
const { attempt, tryRead } = useNotice()
const { ask } = useModals()
const usage = ref<{ blobs: number; built: number } | null>(null)
const dir = ref("")
const extensionDir = ref("")
const target = ref("")
const pairing = ref<{ code: string; expiresAt: number } | null>(null)
const busy = ref(false)
const save = (patch: Record<string, unknown>) => attempt(() => api("POST", "/settings", patch))
const tabs = [
	{ label: "一般", value: "general", icon: "i-lucide-sliders-horizontal" },
	{ label: "Packages 導入", value: "alcom", icon: "i-lucide-boxes" },
	{ label: "ブラウザの拡張", value: "link", icon: "i-lucide-puzzle" },
	{ label: "種類とタグ", value: "labels", icon: "i-lucide-shapes" },
	{ label: "アバター辞書", value: "avatars", icon: "i-lucide-book-user" },
	{ label: "About", value: "about", icon: "i-lucide-info" },
]
const reminders = [
	{ label: "通知しない", value: 0 },
	...[14, 30, 60, 90].map((value) => ({ label: `${value}日`, value })),
]

async function load() {
	const [size, place, extension] = await Promise.all([
		api("GET", "/usage"),
		api("GET", "/data-dir"),
		api("GET", "/extension-folder"),
	])
	usage.value = size
	dir.value = place.path
	extensionDir.value = extension.path
}
onMounted(() => tryRead(load))
watch(
	() => state.value!.extension?.pairedAt,
	() => {
		pairing.value = null
	},
)

async function pair() {
	pairing.value = (await attempt(() => api("POST", "/pair"))).value ?? null
}
async function move() {
	if (
		!(await ask(
			`素材を ${target.value} に複製し、以後の保存先とします。元の場所のファイルは維持されます。`,
			"複製して変更",
			false,
		))
	)
		return
	busy.value = true
	if ((await attempt(() => api("POST", "/data-dir", { path: target.value }), "保存先を変更しました。")).ok) {
		target.value = ""
		await load()
	}
	busy.value = false
}
</script>

<template>
	<section class="page">
		<PageBar>
			<header class="page-head"><h2>設定</h2></header>
			<div class="filter-bar">
				<SideScroll
					><UTabs v-model="settingsTab" :items="tabs" :content="false" variant="link" aria-label="設定の分類"
				/></SideScroll>
			</div>
		</PageBar>
		<div class="prefs">
			<template v-if="settingsTab === 'general'">
				<div class="pref">
					<h3>追加と表示</h3>
					<div>
						<CheckField
							:model-value="state!.settings.moveDownloads"
							label="拡張で受信したファイルを追加後にダウンロードフォルダから削除"
							tip="アプリに複製を保存した後、ダウンロードフォルダのファイルを削除します。無効の場合は両方に残ります。"
							@update:model-value="save({ moveDownloads: $event })"
						/>
						<CheckField
							:model-value="state!.settings.blurAdult"
							label="R-18 の商品の画像をぼかす"
							tip="商品の詳細で「R-18 の商品」を有効にしたものが対象です。"
							@update:model-value="save({ blurAdult: $event })"
						/>
						<CheckField
							:model-value="state!.settings.seller"
							label="販売者の機能を使用"
							tip="自分の商品の更新情報を作成する機能です。購入した素材の管理には不要です。有効にすると、左の一覧に「販売者」を表示します。"
							@update:model-value="save({ seller: $event })"
						/>
						<div class="row">
							<span
								>長期間未確認の商品を通知<HelpTip
									text="指定した日数以上、更新を確認していない商品がある場合に、Windows の通知で案内します。" /></span
							><SelectField
								class="w-32"
								aria-label="長期間未確認の商品を通知"
								:items="reminders"
								:model-value="state!.settings.remindDays"
								@update:model-value="save({ remindDays: $event })"
							/>
						</div>
					</div>
				</div>
				<div class="pref">
					<h3>プロジェクト</h3>
					<div>
						<CheckField
							:model-value="state!.settings.autoScan"
							label="使っていないときにプロジェクトを自動で照合"
							tip="Unity を起動しておらず、パソコンの負荷が低いときに、前回の照合から6時間以上経過したプロジェクトを1件ずつ照合します。"
							@update:model-value="save({ autoScan: $event })"
						/>
					</div>
				</div>
				<div class="pref">
					<h3>
						保存先<HelpTip
							text="素材と商品情報を保存するフォルダです。空き容量の多いドライブに変更可能です。"
						/>
					</h3>
					<div>
						<p class="note">{{ dir }}</p>
						<p v-if="usage">
							元のファイル {{ formatSize(usage.blobs) }}、Packages 導入用のパッケージ
							{{ formatSize(usage.built) }}
						</p>
						<form class="row" @submit.prevent="move">
							<FolderInput
								v-model="target"
								title="新しい保存先の選択"
								required
								placeholder="D:\Avatance"
								aria-label="新しい保存先"
							/><UButton icon="i-lucide-folder-input" type="submit" :loading="busy" :disabled="busy"
								>保存先を変更</UButton
							>
						</form>
					</div>
				</div>
			</template>
			<AlcomSettings v-else-if="settingsTab === 'alcom'" />
			<template v-else-if="settingsTab === 'link'">
				<div class="pref">
					<h3>
						ブラウザの拡張<HelpTip
							text="BOOTH でダウンロードしたファイルを商品名や画像とともに自動で「未整理」に追加します。未接続の場合もファイルのドロップで登録可能です。"
						/>
					</h3>
					<div>
						<p>
							{{ state!.extension ? `接続済み（${formatDate(state!.extension.pairedAt)}）` : "未接続" }}
						</p>
						<div v-if="pairing" class="pair">
							<strong>{{ pairing.code }}</strong
							><CopyButton :text="pairing.code" label="接続用のコードをコピー" /><span
								>5分以内に Avatance Connector のアイコンから入力してください。</span
							>
						</div>
						<FoldSection v-if="!state!.extension" title="拡張の導入手順">
							<ol>
								<li>
									Chrome のアドレス欄に次の URL を入力し、右上の「デベロッパー モード」を有効にしてください。
									<div class="copy">
										<code>chrome://extensions</code
										><CopyButton text="chrome://extensions" label="拡張機能の URL をコピー" />
									</div>
								</li>
								<li>
									「パッケージ化されていない拡張機能を読み込む」を押し、フォルダの選択画面に次のパスを貼り付けて指定してください。
									<div class="copy">
										<code>{{ extensionDir }}</code
										><CopyButton
											:text="extensionDir"
											label="拡張のフォルダのパスをコピー"
										/><UButton
											icon="i-lucide-folder-open"
											@click="attempt(() => api('POST', '/extension-folder'))"
											>開く</UButton
										>
									</div>
								</li>
								<li>下のボタンでコードを表示し、拡張のアイコンから入力してください。</li>
							</ol>
						</FoldSection>
						<UButton icon="i-lucide-key-round" @click="pair">{{
							state!.extension ? "再接続" : "接続用のコードを表示"
						}}</UButton>
					</div>
				</div>
			</template>
			<template v-else-if="settingsTab === 'labels'">
				<div class="pref">
					<h3>
						種類<HelpTip
							:text="`商品の分類です。名前を変更すると、設定済みの商品にも反映します。削除すると、その種類の商品は未設定になります。${AVATAR_SCOPE_TIP}`"
						/>
					</h3>
					<DefinitionList kind="categories" label="種類" />
				</div>
				<div class="pref">
					<h3>
						タグ<HelpTip
							text="分類用の自由な語句です。名前を変更すると、設定済みの商品にも反映します。削除すると、すべての商品から除外します。"
						/>
					</h3>
					<DefinitionList kind="tags" label="タグ" />
				</div>
			</template>
			<AboutSettings
				v-else-if="settingsTab === 'about'"
				:check-updates="state!.settings.checkUpdates"
				@save="save"
			/>
			<template v-else>
				<div class="pref">
					<h3>
						アバター辞書<HelpTip
							text="対応アバターの候補と、ファイル名や商品名からの検出に使用する名前です。別名に英字表記や略称を登録すると、検出の対象が増えます。"
						/>
					</h3>
					<AvatarDictionary />
				</div>
			</template>
		</div>
	</section>
</template>
