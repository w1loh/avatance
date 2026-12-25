<script setup lang="ts">
const { state, products } = useSync()
const { show, include } = useProductActions()
const hidden = computed(() => products.value.filter((p) => p.hidden && !p.deletedAt))
</script>

<template>
	<div class="pref">
		<h3>非表示の商品<HelpTip :text="HIDE_TIP" /></h3>
		<div>
			<ul v-if="hidden.length" class="hidden-items">
				<li v-for="p in hidden" :key="p.id">
					<span>{{ p.name }}<small>{{ p.shop }}</small></span>
					<UButton icon="i-lucide-eye" :aria-label="`「${p.name}」を再表示`" @click="show([p.id])"
						>再表示</UButton
					>
				</li>
			</ul>
			<p v-else class="note">非表示の商品はありません。</p>
		</div>
	</div>
	<div class="pref">
		<h3>
			登録対象外の商品<HelpTip
				text="「今後の登録対象から除外」を選んだ商品です。解除すると、次のダウンロードから登録の対象に戻り、保存済みのファイルは未整理に戻ります。"
			/>
		</h3>
		<div>
			<ul v-if="state!.excluded.length" class="hidden-items">
				<li v-for="item in state!.excluded" :key="item.itemId">
					<span>{{ item.name || `商品番号 ${item.itemId}` }}<small>{{ item.shop }}</small></span>
					<UButton
						icon="i-lucide-undo-2"
						:aria-label="`「${item.name || item.itemId}」の除外を解除`"
						@click="include(item.itemId)"
						>除外を解除</UButton
					>
				</li>
			</ul>
			<p v-else class="note">登録対象外の商品はありません。</p>
		</div>
	</div>
</template>
