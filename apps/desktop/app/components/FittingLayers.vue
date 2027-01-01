<script setup lang="ts">
import type { FittingState } from "~/composables/useFitting"

const props = defineProps<{ fitting: FittingState }>()
const { room, garments, leadId } = props.fitting
</script>

<template>
	<div class="layers">
		<FittingStats :fitting="fitting" />
		<ul aria-label="着用中の商品">
			<template v-if="room">
				<FittingLayer
					v-for="garment in garments"
					:key="garment.productId"
					:fitting="fitting"
					:garment="garment"
					:leads="garment.productId === leadId"
				/>
			</template>
		</ul>
	</div>
</template>
