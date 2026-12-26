<script setup lang="ts">
const { go } = useNav()
const { avatars, avatarId, choose } = useFittingAvatar()
const LIMITS =
	"衣装は FBX の位置と大きさのまま重ねます。prefab での移動や拡大縮小、Modular Avatar の設定、揺れもの、シェーダーの効果は反映しません。体型を変更したアバターとは合わない場合があります。"
watch(
	avatars,
	(list) => {
		if (avatarId.value && !list.some(({ id }) => id === avatarId.value)) choose("")
	},
	{ immediate: true },
)
</script>

<template>
	<section class="page" :class="{ fitting: avatarId }">
		<PageBar>
			<header class="page-head">
				<UButton
					v-if="avatarId"
					icon="i-lucide-arrow-left"
					variant="ghost"
					aria-label="アバターの一覧に戻る"
					title="アバターの一覧に戻る"
					@click="choose('')"
				/>
				<h2>試着室</h2>
				<HelpTip :text="LIMITS" />
				<span class="spacer" />
				<FittingSave v-if="avatarId" />
			</header>
		</PageBar>
		<div v-if="!avatars.length" class="empty">
			<p>試着に使用するアバターの商品がありません。アバターの商品の詳細で「アバター名」を設定してください。</p>
			<UButton icon="i-lucide-boxes" class="mt-3" @click="go('all')">商品の一覧を開く</UButton>
		</div>
		<FittingAvatars v-else-if="!avatarId" />
		<FittingRoom v-else />
	</section>
</template>
