import type { InstallRequest, ReleaseRequest, SellerRequest } from "~/types"

const releaseRequest = ref<ReleaseRequest | null>(null)
const batchHashes = ref<string[] | null>(null)
const installRequest = ref<InstallRequest | null>(null)
const sellerRequest = ref<SellerRequest | null>(null)
const offerId = ref<string | null>(null)
const registeredId = ref<string | null>(null)

export const useRequests = () => ({
	releaseRequest,
	batchHashes,
	installRequest,
	sellerRequest,
	offerId,
	registeredId,
})
