import type { License } from "@avatance/shared"
import type { IndexRelease, Release, ReleaseFile, SellerVersion } from "~~/shared/types"

export interface LicenseView {
	license: License
	version: string
	origin: string
	fileName: string | null
}

const sourceOf = (fileName: string, { document }: License) =>
	document?.path ? `「${fileName}」に同梱の PDF ` : `「${fileName}」`

export const NO_LICENSE = "利用規約の PDF は含まれていません"

export function bundledLicense(version: string, files: ReleaseFile[]): LicenseView | null {
	const file = files.find((f) => f.inspection.license)
	if (!file) return null
	return {
		license: file.inspection.license!,
		version,
		origin: `${sourceOf(file.name, file.inspection.license!)}から読み取った内容です。`,
		fileName: file.name,
	}
}

export const releaseLicense = (r: Release) => bundledLicense(releaseTitle(r), r.files)

export function indexLicense(r: IndexRelease): LicenseView | null {
	const { license } = r
	if (!license) return bundledLicense(r.version, r.contents)
	return {
		license,
		version: r.version,
		origin: "販売者が配布インデックスで示した内容です。",
		fileName: r.contents.find((f) => f.hash === license.document?.sha256)?.name ?? null,
	}
}

export function sellerLicense(v: SellerVersion): LicenseView | null {
	const { license } = v
	if (!license) return null
	const { document } = license
	const fileName = v.files.find((f) => f.sha256 === document?.sha256)?.name ?? null
	const origin = !document
		? "PDF から手動で読み込んだ内容です。"
		: fileName
			? `${sourceOf(fileName, license)}から自動で読み込んだ内容です。`
			: "前のバージョンから引き継いだ内容です。"
	return { license, version: v.version, origin, fileName }
}
