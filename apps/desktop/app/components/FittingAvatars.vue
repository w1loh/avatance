<script setup lang="ts">
const { avatars, choose } = useFittingAvatar()
</script>

<template>
	<p class="note">試着に使用するアバターを選択してください。</p>
	<ul class="cards" aria-label="アバター">
		<li v-for="{ id, name, product } in avatars" :key="id">
			<button type="button" @click="choose(id)">
				<span class="thumb" :class="{ blur: isBlurred(product) }"
					><img v-if="product.thumbnail" :src="thumbUrl(product.thumbnail)!" alt="" loading="lazy" /><UIcon
						v-else
						name="i-lucide-user-round"
				/></span>
				<span class="name">{{ name }}</span>
				<small>{{ product.name }}</small>
			</button>
		</li>
	</ul>
</template>
