<script setup lang="ts">
const { avatars, choose } = useOutfit()
</script>

<template>
	<p class="note">試着に使用するアバターを選択してください。</p>
	<ul class="cards" aria-label="アバター">
		<li v-for="{ id, name, product } in avatars" :key="id">
			<button type="button" @click="choose(id)">
				<ProductThumb :product="product" icon="i-lucide-user-round" />
				<span class="name">{{ name }}</span>
				<small>{{ product.name }}</small>
			</button>
		</li>
	</ul>
</template>
