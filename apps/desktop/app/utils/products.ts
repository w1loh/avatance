export const isBlurred = (product?: { adult: boolean } | null) =>
	!!product?.adult && !!useSync().state.value?.settings.blurAdult
