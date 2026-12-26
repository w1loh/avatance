<script setup lang="ts">
import type { Product } from "~~/shared/types"

const { product, icon } = defineProps<{
	product?: Pick<Product, "thumbnail" | "categoryId" | "adult"> | null
	icon?: string
}>()
</script>

<template>
	<span class="thumb" :class="{ blur: isBlurred(product) }"
		><img
			v-if="product?.thumbnail"
			:src="thumbUrl(product.thumbnail)!"
			alt=""
			loading="lazy"
			draggable="false" /><UIcon v-else :name="icon ?? categoryIcon(product?.categoryId ?? null)"
	/></span>
</template>
