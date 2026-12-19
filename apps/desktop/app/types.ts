import type {
	IndexSource,
	MigrationSource,
	Package,
	Product,
	ProductLicense,
	ProjectUse,
	Release,
	SourceFile,
} from "~~/shared/types"

export type View = "all" | "inbox" | "check" | "projects" | "trash" | "indexes" | "seller" | "settings"
export type SettingsTab = "general" | "alcom" | "link" | "labels" | "avatars" | "about"
export type PanelTab = "detail" | "versions"

export interface ProductDetail {
	product: Product
	packages: Package[]
	index: IndexSource | null
	source: (MigrationSource & { vpmName: string }) | null
	projects: ProjectUse[]
	license: ProductLicense | null
}
export interface ReleaseRequest {
	releaseId?: string
	productId?: string
	packageId?: string
	hashes?: string[]
	fresh?: string[]
}
export interface InstallRequest {
	projectId?: string
	productIds?: string[]
	releaseId?: string
	entries?: string[]
	guids?: string[]
	releases?: Record<string, { releaseId: string; entries: string[] }>
	skipped?: string[]
}
export interface SellerRequest {
	release: Release
	name: string
}
export interface ReleaseRow {
	hash: string
	name: string
	size: number
	inspection: SourceFile["inspection"]
	kind: "unity" | "archive"
	entries: string[]
}
export type Outcome<T> = { ok: true; value: T } | { ok: false; value?: undefined }
export type Tone = "ok" | "warn" | "muted"
