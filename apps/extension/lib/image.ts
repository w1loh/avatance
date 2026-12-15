import { isBoothImage } from "@avatance/shared"

export async function fetchImage(url: string | null | undefined): Promise<string | undefined> {
	if (!isBoothImage(url)) return
	const original = url.replace(/^(https:\/\/[^/]+)\/c\/[^/]+\//, "$1/")
	return (await load(original)) ?? (original === url ? undefined : await load(url))
}

async function load(url: string): Promise<string | undefined> {
	try {
		const response = await fetch(url, { credentials: "omit" })
		const blob = await response.blob()
		if (!response.ok || blob.size > 2_500_000 || !/^image\/(png|jpeg|webp)$/.test(blob.type)) return
		return await new Promise<string>((resolve, reject) => {
			const reader = new FileReader()
			reader.onload = () => resolve(reader.result as string)
			reader.onerror = () => reject(reader.error)
			reader.readAsDataURL(blob)
		})
	} catch {}
}
