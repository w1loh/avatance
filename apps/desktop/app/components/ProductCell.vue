<script setup lang="ts">
import type { Product } from "~~/shared/types"

defineProps<{ product?: Pick<Product, "thumbnail" | "categoryId" | "adult"> | null; name: string; note?: string }>()
</script>

<template>
	<div class="item">
		<span class="thumb small" :class="{ blur: isBlurred(product) }"
			><img
				v-if="product?.thumbnail"
				:src="`/api/thumbnails/${product.thumbnail}`"
				alt=""
				loading="lazy"
				draggable="false" /><UIcon v-else :name="categoryIcon(product?.categoryId ?? null)"
		/></span>
		<div>
			<div class="named">
				<CategoryIcon :id="product?.categoryId" /><slot><span>{{ name }}</span></slot>
			</div>
			<p v-if="note" class="note">{{ note }}</p>
		</div>
	</div>
</template>
