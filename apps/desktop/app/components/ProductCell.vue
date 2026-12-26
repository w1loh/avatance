<script setup lang="ts">
import type { Product } from "~~/shared/types"

defineProps<{ product?: Pick<Product, "thumbnail" | "categoryId" | "adult"> | null; name: string; note?: string }>()
</script>

<template>
	<div class="item">
		<ProductThumb class="small" :product="product" />
		<div>
			<div class="named">
				<CategoryIcon :id="product?.categoryId" /><slot><span>{{ name }}</span></slot>
			</div>
			<p v-if="note" class="note">{{ note }}</p>
		</div>
	</div>
</template>
