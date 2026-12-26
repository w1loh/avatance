<script setup lang="ts">
import type { FittingRoom } from "~/composables/useFitting"

const props = defineProps<{ fitting: FittingRoom }>()
const { room, garments, leadId } = props.fitting
const opened = ref<string | null>(null)
</script>

<template>
	<ul class="layers" aria-label="着用中の商品">
		<template v-if="room">
			<FittingLayer
				v-for="garment in garments"
				:key="garment.productId"
				:fitting="fitting"
				:garment="garment"
				:leads="garment.productId === leadId"
				:open="opened === garment.productId"
				@toggle="opened = opened === garment.productId ? null : garment.productId"
			/>
		</template>
	</ul>
</template>
