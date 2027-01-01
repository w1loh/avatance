<script setup lang="ts">
const { settingsTab } = useNav()
const tabs = [
	{ label: "一般", value: "general", icon: "i-lucide-sliders-horizontal" },
	{ label: "Packages 導入", value: "alcom", icon: "i-lucide-boxes" },
	{ label: "ブラウザの拡張", value: "link", icon: "i-lucide-puzzle" },
	{ label: "種類とタグ", value: "labels", icon: "i-lucide-shapes" },
	{ label: "アバター辞書", value: "avatars", icon: "i-lucide-book-user" },
	{ label: "モーションプレビュー", value: "motions", icon: "i-lucide-person-standing" },
	{ label: "その他", value: "other", icon: "i-lucide-ellipsis" },
]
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
			<KeepAlive>
				<GeneralSettings v-if="settingsTab === 'general'" />
				<ExtensionSettings v-else-if="settingsTab === 'link'" />
			</KeepAlive>
			<AlcomSettings v-if="settingsTab === 'alcom'" />
			<LabelSettings v-else-if="settingsTab === 'labels'" />
			<MotionSettings v-else-if="settingsTab === 'motions'" />
			<template v-else-if="settingsTab === 'other'">
				<HiddenItems />
				<BackupList />
			</template>
			<div v-else-if="settingsTab === 'avatars'" class="pref">
				<h3>
					アバター辞書<HelpTip
						text="対応アバターの候補と、ファイル名や商品名からの検出に使用する名前です。別名に英字表記や略称を登録すると、検出の対象が増えます。"
					/>
				</h3>
				<AvatarDictionary />
			</div>
		</div>
	</section>
</template>
