const marks = ref<string[]>([])

export const useReveal = () => ({ marks })

export function watchReveal() {
	const { reveal } = useSync()
	const { go, selected } = useNav()
	const { releaseRequest } = useRequests()
	watch(reveal, (next) => {
		if (!next) return
		reveal.value = null
		if ("productId" in next) {
			go("all")
			selected.value = next.productId
			return
		}
		go("inbox")
		if (next.release) releaseRequest.value = { hashes: next.hashes }
		else marks.value = next.hashes
	})
}
