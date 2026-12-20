<script setup lang="ts">
const doors = [1234564, 1234565, 1234566, 1234567, 1234568, 1234569]
</script>

<template>
	<figure
		class="index-figure"
		role="img"
		aria-label="販売者は看板に当たる Cloudflare などの公開先に新しいバージョンを掲示し、ロッカーに当たる BOOTH に商品を収納する。購入者の PC は看板を確認し、購入者のログインでロッカーから商品を取得する。"
	>
		<div class="actor seller"><b>販売者</b></div>
		<div class="hop post"><span>新しいバージョンを掲示</span><i /></div>
		<div class="place board">
			<b>看板<small>Cloudflare など</small></b>
			<div class="sign">
				<strong>衣装 1.1.0</strong>
				<span>ロッカー番号<code>1234567</code></span>
				<span>照合用の値<code>9f2c…a41b</code></span>
			</div>
			<p>誰でも閲覧可能。商品は置かない</p>
		</div>
		<div class="hop look"><span>1日1回、看板を確認</span><i /></div>
		<div class="actor buyer"><b>購入者の PC</b><small>Avatance</small></div>
		<div class="hop store"><span>商品を収納</span><i /></div>
		<div class="place locker">
			<b>ロッカー<small>BOOTH</small></b>
			<div class="doors">
				<span v-for="d in doors" :key="d" :class="{ open: d === 1234567 }"><em>{{ d }}</em></span>
			</div>
			<p>購入者のログインでのみ開く</p>
		</div>
		<div class="hop take"><span>更新時に商品を取得</span><i /></div>
	</figure>
</template>
