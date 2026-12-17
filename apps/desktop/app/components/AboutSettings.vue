<script setup lang="ts">
import type { LicenseList } from "~~/shared/types"
import { version } from "../../package.json"

const { attempt } = useNotice()
defineProps<{ checkUpdates: boolean }>()
const emit = defineEmits<{ save: [patch: { checkUpdates: boolean }] }>()
const list = ref<LicenseList>({ components: [], texts: [] })
const text = ref("")
const loaded = ref<boolean | null>(null)
const links = [
	{ to: "site", name: "ウェブサイト", label: "dev.w1loh.com", icon: "i-lucide-globe" },
	{ to: "mail", name: "メール", label: "dev@w1loh.com", icon: "i-lucide-mail" },
	{ to: "mixi2", name: "mixi2", label: "@w1loh", icon: "i-lucide-at-sign", tip: "こっちのほうが「おもしろい」ので" },
]
const shown = ref<LicenseList["components"][number] | null>(null)
const found = computed(() =>
	list.value.components.filter((c) => foldText(`${c.name} ${c.license}`).includes(foldText(text.value.trim()))),
)

onMounted(() =>
	attempt(async () => {
		list.value = await api<LicenseList>("GET", "/licenses")
	}).then(() => (loaded.value = list.value.components.length > 0)),
)
</script>

<template>
	<div class="pref">
		<h3>Avatance</h3>
		<div>
			<div class="about">
				<i class="logo" />
				<div>
					<strong>Avatance（アバタンス）</strong>
					<p class="note">バージョン {{ version }}</p>
				</div>
			</div>
			<div class="profile">
				<img src="/author.webp" alt="" width="44" height="44" />
				<div>
					<p>作者: w1loh</p>
					<div class="author">
						<UTooltip v-for="l in links" :key="l.to" :text="l.tip" :disabled="!l.tip" :delay-duration="2000"
							><UButton
								:icon="l.icon"
								variant="link"
								@click="attempt(() => api('POST', '/author', { to: l.to }))"
								>{{ l.label }}<small>{{ l.name }}</small></UButton
							></UTooltip
						>
					</div>
				</div>
			</div>
			<p>ライセンス: MIT License</p>
		</div>
	</div>
	<UpdatePref :enabled="checkUpdates" @toggle="emit('save', { checkUpdates: $event })" />
	<div class="pref">
		<h3>非公式のアプリ</h3>
		<div>
			<p>Avatance は個人が開発している非公式のアプリです。ALCOM、VRChat とは一切関係がありません。</p>
			<p>
				ALCOM および vrc-get の開発者、VRChat Inc.、BOOTH を運営するピクシブ株式会社、Unity Technologies
				による承認、提携、支援を受けたものではありません。Avatance
				に関する問い合わせを各社および各開発者に送信しないでください。
			</p>
			<p class="note">
				VRChat、BOOTH、Unity
				などの名称は各権利者の商標または登録商標です。対応するサービスやソフトウェアを示す目的でのみ使用しています。
			</p>
		</div>
	</div>
	<div class="pref">
		<h3>
			使用ライブラリ<HelpTip
				text="Avatance に含まれるソフトウェアと、そのライセンスです。クリックすると全文を表示します。"
			/>
		</h3>
		<div class="definitions">
			<div class="row dictionary-search">
				<UInput
					v-model="text"
					type="search"
					icon="i-lucide-search"
					placeholder="名前またはライセンスで検索"
					aria-label="使用ライブラリを検索"
				/><small class="flex-none">{{ found.length }}件</small>
			</div>
			<ul v-if="found.length">
				<li v-for="c in found" :key="`${c.name} ${c.version}`">
					<button type="button" class="avatar-entry" :title="c.license" @click="shown = c">
						<span>{{ c.name }}<small>{{ c.version }}</small></span
						><small class="license">{{ c.license }}</small>
					</button>
				</li>
			</ul>
			<p v-else-if="loaded !== null" class="note">
				{{ text ? "一致するライブラリがありません。" : "一覧を読み込めません。" }}
			</p>
		</div>
	</div>
	<BaseModal v-if="shown" :title="`${shown.name} ${shown.version}`" width="max-w-200" @close="shown = null">
		<p class="note">
			{{ shown.license }}<template v-if="shown.url"><br />{{ shown.url }}</template>
		</p>
		<pre>{{ list.texts[shown.text] }}</pre>
	</BaseModal>
</template>
