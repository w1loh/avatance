import { CARD_LIMIT, isAvatanceName } from "@avatance/shared"
import type { SourceFile } from "~~/shared/types"

type Received = { packageId: string; name: string; registered: boolean }

const uploading = ref<{ done: number; total: number } | null>(null)

async function receive(source: File | string) {
	const { attempt, toast } = useNotice()
	const result = await attempt(async () => {
		if (typeof source === "string") return api<Received>("POST", "/offers/open", { path: source })
		if (source.size > CARD_LIMIT) throw new ApiError(".avatance ファイルの形式が不正です。")
		return api<Received | null>("POST", `/offers?name=${encodeURIComponent(source.name)}`, source)
	})
	if (result.value?.registered) toast(`「${result.value.name}」は登録済みです。`)
	else if (result.value) useRequests().offerId.value = result.value.packageId
	return !result.ok || result.value !== null
}

async function takeCards(files: File[]) {
	const rest: File[] = []
	for (const file of files) {
		const likely = isAvatanceName(file.name) || (/\.zip$/i.test(file.name) && file.size <= CARD_LIMIT)
		if (!likely || !(await receive(file))) rest.push(file)
	}
	return rest
}

async function upload(files: File[]): Promise<{ all: SourceFile[]; fresh: string[] }> {
	const { toast } = useNotice()
	const all: SourceFile[] = []
	const fresh: string[] = []
	uploading.value = { done: 0, total: files.length }
	try {
		for (const file of files) {
			const started = Date.now()
			try {
				const saved = await api<SourceFile>("POST", `/files?name=${encodeURIComponent(file.name)}`, file)
				all.push(saved)
				if (Date.parse(saved.createdAt) >= started) fresh.push(saved.hash)
			} catch (error) {
				toast(`${file.name}: ${(error as Error).message}`, true)
			}
			uploading.value.done++
		}
		await useSync().refresh()
	} finally {
		uploading.value = null
	}
	return { all, fresh }
}

async function take(chosen: File[], folder = false) {
	const { state } = useSync()
	const { view, selected, go } = useNav()
	const { releaseRequest, batchHashes } = useRequests()
	const { toast } = useNotice()
	if (view.value === "seller") return useSeller().addFiles(chosen)
	const files = await takeCards(chosen)
	if (!files.length) return
	const { all, fresh } = await upload(files)
	const inbox = all.filter((f) => state.value!.inbox.some((i) => i.hash === f.hash)).map((f) => f.hash)
	const added = all.filter((f) => !inbox.includes(f.hash) && fresh.includes(f.hash)).length
	const used = all.length - inbox.length - added
	if (added) toast(`${added}件を、登録済みの商品のファイルとして追加しました。`)
	if (used) toast(`${used}件はすでに使用中のファイルです。`)
	if (!inbox.length) return
	if (releaseRequest.value) releaseRequest.value = { ...releaseRequest.value, hashes: inbox, fresh }
	else if (folder || files.length > 5) {
		go("inbox")
		batchHashes.value = inbox
	} else releaseRequest.value = { hashes: inbox, fresh, productId: selected.value ?? undefined }
}

export const useIntake = () => ({ uploading, receive, takeCards, upload, take })
