export interface Release {
	version: string
	published: string
	name: string
	url: string
}

interface Asset {
	name: string
	browser_download_url: string
}

const format = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "long", timeStyle: "short" })

export async function latestRelease(repository: string, token = ""): Promise<Release | null> {
	if (!repository) return null
	const response = await fetch(`https://api.github.com/repos/${repository}/releases/latest`, {
		headers: { accept: "application/vnd.github+json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
	}).catch(() => null)
	if (!response?.ok) return null
	const { tag_name, published_at, assets } = (await response.json()) as {
		tag_name: string
		published_at: string
		assets: Asset[]
	}
	const asset = assets.find((a) => a.name.endsWith("_x64-setup.exe"))
	if (!asset) return null
	return {
		version: tag_name.replace(/^v/, ""),
		published: format.format(new Date(published_at)),
		name: asset.name,
		url: asset.browser_download_url,
	}
}
