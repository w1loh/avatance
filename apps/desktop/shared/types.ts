import type { License, Placement } from "@avatance/shared"
import type { VpmManifest } from "../server/lib/inspect"

export const FIRST_VERSION = "1.0.0"
export const MAIN_PACKAGE = "本体"
export const packageLabel = (name: string): string => (name === MAIN_PACKAGE ? "" : name)
export interface UnityPackageInfo {
	path: string
	assets: number
	hasScripts: boolean
}

export interface UnityProject {
	name: string
	path: string
}

export type ProjectKind = "avatar" | "world" | null
export interface ProjectSummary {
	id: string
	name: string
	path: string
	unity: string
	kind: ProjectKind
	running: boolean
	manual: boolean
	alcom: boolean
	missing: boolean
	scannedAt: string | null
	createdAt: string | null
	modifiedAt: string | null
	count: number | null
	updates: number | null
	avatars: string[]
	thumbnail: string | null
	covered: boolean
	favorite: boolean
	note: string
	busy: boolean
}
export interface ProjectItem {
	packageId: string
	productId: string
	name: string
	packageName: string
	place: "assets" | "packages"
	state: "installed" | "partial"
	versions: string[]
	releaseIds: string[]
	newer: string | null
	present: number
	total: number
	changed: number
	mixed: number
	mismatch: number
	size: number
	entries: string[]
	folders: string[]
	duplicate: boolean
	migrated: boolean
	unowned: boolean
	placement: Placement | null
	needs: PackageNeed[]
}
export interface PackageNeed {
	name: string
	label: string
	range: string
	version: string | null
}
export interface InstallCheck {
	needs: PackageNeed[]
	variants: string[]
	programs: ProgramReport | null
}
export const AUTO_KINDS = ["load", "import", "scene", "build"] as const
export const POWER_KINDS = ["network", "process", "outside", "registry", "load", "hidden", "unread"] as const
export type AutoKind = (typeof AUTO_KINDS)[number]
export type PowerKind = (typeof POWER_KINDS)[number]
export interface ProgramPaths {
	count: number
	paths: string[]
	fresh: boolean
}
export interface ProgramFinding<T extends AutoKind | PowerKind> extends ProgramPaths {
	kind: T
}
export interface ProgramReport {
	total: number
	auto: ProgramFinding<AutoKind>[]
	powers: ProgramFinding<PowerKind>[]
	opaque: ProgramPaths
}
export const hasUpdate = (item: Pick<ProjectItem, "newer" | "place" | "duplicate">) =>
	!!item.newer && !(item.place === "assets" && item.duplicate)
export interface ProjectUpdate {
	projectId: string
	projectName: string
	item: ProjectItem
}
export interface ProjectFile {
	path: string
	guid: string
	size: number
	state: "same" | "changed" | "mixed" | "missing"
}
export interface ProjectReference {
	path: string
	count: number
}
export interface RemoveResult {
	removed: number
	backup: string
}
export interface ProjectDetail {
	project: ProjectSummary
	items: ProjectItem[]
	packages: { name: string; displayName: string; version: string; author?: string; url?: string }[]
	unknown: { name: string; files: number }[]
	placed: { folder: string; files: number }[]
	avatars: ProjectAvatar[]
	mistaken: { packageId: string; name: string }[]
	shared: number
	error: string | null
	scanning: boolean
}
export interface ProjectAvatar {
	key: string
	name: string
	scene: string
	active: boolean
	world: boolean
	saved: number
	picture: string | null
	load: AvatarLoad | null
	fresh: boolean
}
export interface AvatarLoad {
	triangles: number
	visible: number
	skinned: number
	basic: number
	slots: number
	bits: number
	missing: number
	dynamic: boolean
}
export interface Portrait {
	image: string
	face: string | null
	load: AvatarLoad | null
}
export interface PortraitTarget {
	projectId: string
	avatar: ProjectAvatar
}
export interface PortraitOffer {
	target: PortraitTarget | null
	left: number
	scan: { done: number; total: number; percent: number } | null
}
export interface CreditProduct {
	productId: string
	name: string
	shop: string
	url: string
	versions: string[]
	credit: "required" | "free" | "unknown"
	condition: string
}
export interface CreditPackage {
	name: string
	displayName: string
	version: string
	author: string
	url: string
}
export const CREDIT_EXTRA_LIMITS = { count: 200, text: 200, url: 1000 }
export interface CreditExtra {
	name: string
	by: string
	url: string
}
export interface Credits {
	project: string
	products: CreditProduct[]
	packages: CreditPackage[]
	extras: CreditExtra[]
}
export interface InstallItem {
	path: string
	kind: "add" | "same" | "old" | "edited" | "managed" | "folder" | "conflict"
}
export interface InstallPlan {
	id: string
	items: InstallItem[]
	leftover: string[]
	size: number
}
export interface InstallResult {
	added: number
	replaced: number
	backup: string | null
}
export interface ProjectUse {
	id: string
	name: string
	kind: ProjectKind
	packageName: string
	versions: string[]
	place: "assets" | "packages"
	state: "installed" | "partial"
	migrated: boolean
	scannedAt: string
}

export interface Inspection {
	type: "zip" | "unitypackage" | "other"
	unityPackages: UnityPackageInfo[]
	vpm: VpmManifest | null
	docs: string[]
	license?: License | null
	suggestedKind: "unity" | "archive"
	error: string | null
}

export interface SourceFile {
	hash: string
	name: string
	size: number
	boothItemId: string | null
	ignored: boolean
	createdAt: string
	inspection: Inspection
}

export interface BoothSuggestion {
	itemId: string
	shop: string
	url: string
	thumbnail: string | null
	categoryId: string | null
	tags: string[]
	adult: boolean
}
export interface Suggestion {
	productId: string | null
	booth: BoothSuggestion | null
	packageId: string | null
	name: string
	label: string
	version: string
	avatars: string[]
	packageName: string
}
export type InboxFile = SourceFile & { suggestion: Suggestion }

export interface ReleaseFile {
	hash: string
	kind: "unity" | "archive"
	entries: string[] | null
	name: string
	size: number
	inspection: Inspection
}

export interface Release {
	id: string
	packageId: string
	label: string
	version: string
	state: "draft" | "finalized"
	revision: number
	deps: Record<string, string>
	builtSha256: string | null
	builtError: string | null
	createdAt: string
	finalizedAt: string | null
	deletedAt: string | null
	files: ReleaseFile[]
}

export interface Package {
	id: string
	productId: string
	name: string
	vpmName: string
	published: boolean
	shared: boolean
	migratedTo: string | null
	avatars: string[]
	releases: Release[]
}

export const CHECK_LIMIT = 10
export const OPENABLE =
	/\.(txt|md|pdf|rtf|docx|xlsx|json|csv|png|jpe?g|webp|gif|bmp|tga|psd|clip|exr|hdr|tiff?|fbx|obj|blend|vrm|spp|mp4|mov|webm|mp3|wav|ogg|cs|shader|hlsl|cginc|zip)$/i
export const IMAGE_TYPES: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif",
	bmp: "image/bmp",
}
export const extensionOf = (path: string) => /\.([^./\\]+)$/.exec(path)?.[1]!.toLowerCase() ?? ""
export const MODEL = /\.(fbx|omochi)$/i
export const MESH = /\.(asset|mesh)$/i
export const PREFAB = /\.prefab$/i
export const CLIP = /\.anim$/i
export const CONTROLLER = /\.controller$/i

export interface ControllerMotions {
	clips: { state: string; path: string }[]
	others: number
	missing: number
}

export interface FittingPrefab {
	releaseId: string | null
	hash: string
	package: string
	path: string
}
export interface FittingItem {
	productId: string
	prefabs: FittingPrefab[]
}
export interface Fitting {
	avatar: FittingItem | null
	items: FittingItem[]
}

export interface LookMaterial {
	name: string
	color: [number, number, number, number]
	alpha: boolean
	cutoff: number
	texture: number | null
	clear?: boolean
	tile?: [width: number, height: number, x: number, y: number]
}

export interface ModelLook {
	id: string | null
	materials: LookMaterial[]
}

export type MoveKey = `${"p" | "r" | "s"}${"x" | "y" | "z"}` | "rw"
export type Move = Partial<Record<MoveKey, number>>

export interface PrefabJoint {
	name: string
	parent: number | null
	link: string | null
	move: Move
}

export interface MeshSwap {
	model: number | null
	mesh: string
}

export interface Place {
	names: string[]
	off: number[]
	below: string | null
}

export interface EffectTarget {
	place: Place | null
	path: string
}

export type Effect<Material = number> =
	| { kind: "shape"; target: EffectTarget; name: string; value: number }
	| { kind: "object"; target: EffectTarget; active: boolean }
	| { kind: "material"; target: EffectTarget; slot: number; to: Material | null }
	| { kind: "swap"; target: EffectTarget | null; from: Material | null; to: Material | null }
	| { kind: "sync"; target: EffectTarget; name: string; local: string; curve: ClipCurve["keys"] | null }

export interface Reaction<Material = number> {
	place: Place
	on: boolean
	inverted: boolean
	effects: Effect<Material>[]
}

export interface Graft {
	joint: number
	bone: string
	merges: { prefix: string; suffix: string } | null
	snaps: { to: string | null; position: boolean; rotation: boolean } | null
}

export interface PrefabUse {
	key: string
	bones: number[]
	node: number | null
	base: number | null
	moves: Record<string, Move>
	swaps: Record<string, MeshSwap>
	mesh: string | null
	path: string[]
	off: number[]
	enabled: boolean
	hidden: string[]
	gone: boolean
	goneParts: string[]
	materials: Record<string, (number | null)[]>
	weights: Record<string, (number | null)[]>
}

export interface ClipCurve {
	target: "object" | "renderer" | "shape"
	path: string
	name: string
	keys: (number | null)[]
}

export interface ModelClip {
	path: string
	length: number
	curves: ClipCurve[]
}

export interface PrefabModel {
	path: string
	scale: number
	ids: Record<string, string>
	remap: Record<string, number | null>
	uses: PrefabUse[]
}

export interface SyncedParameter {
	name: string
	own: boolean
	bits: number
}

export interface PrefabLook {
	id: string
	synced: SyncedParameter[]
	dynamic: boolean
	missing: number
	materials: LookMaterial[]
	models: PrefabModel[]
	joints: PrefabJoint[]
	reactions: Reaction[]
	grafts: Graft[]
	clips: ModelClip[]
}

export interface WorldLook extends PrefabLook {
	spawn: number | null
}
export interface WorldScene {
	scene: string
	chosen: boolean
}
export const BUILTIN = { guid: "0000000000000000e000000000000000", path: "Library/unity default resources" }

export const IMPORTABLE =
	/\.(png|jpe?g|tga|psd|psb|tiff?|bmp|gif|exr|hdr|fbx|obj|blend|wav|mp3|ogg|aiff?|mp4|mov|webm|ttf|otf|mat|prefab|anim|controller|overridecontroller|mask|asset|shader|cginc|hlsl)$/i

export interface Product {
	id: string
	kind: "manual" | "indexed"
	name: string
	shop: string
	url: string
	boothItemId: string | null
	folderId: string | null
	note: string
	adult: boolean
	thumbnail: string | null
	published: boolean
	hidden: boolean
	checkedAt: string | null
	createdAt: string
	deletedAt: string | null
	tags: string[]
	categoryId: string | null
	sourceTags: string[]
}

export interface ProductSummary extends Product {
	avatars: string[]
	latestLabel: string | null
	latestAt: string | null
	files: string[]
	packageCount: number
	hasDraft: boolean
	hasError: boolean
	licenses: string[]
}

export const GENERIC_AVATAR = "汎用"
export const FAVORITES = "0000000000000001"
export const LABEL_ICONS = {
	folder: "フォルダ",
	tag: "タグ",
	star: "星",
	heart: "ハート",
	bookmark: "しおり",
	flag: "旗",
	pin: "ピン",
	crown: "王冠",
	gem: "宝石",
	sparkles: "きらめき",
	gift: "贈り物",
	"shopping-bag": "買い物袋",
	package: "箱",
	archive: "保管箱",
	clock: "時計",
	"circle-check": "完了",
	"user-round": "人物",
	"users-round": "複数の人物",
	cat: "猫",
	dog: "犬",
	rabbit: "兎",
	bird: "鳥",
	fish: "魚",
	"paw-print": "足跡",
	shirt: "衣服",
	scissors: "はさみ",
	glasses: "眼鏡",
	footprints: "靴跡",
	palette: "パレット",
	image: "画像",
	camera: "カメラ",
	music: "音符",
	sun: "太陽",
	moon: "月",
	snowflake: "雪",
	leaf: "葉",
	"flower-2": "花",
	cherry: "桜桃",
	mountain: "山",
	house: "家",
	"gamepad-2": "ゲーム",
	wrench: "工具",
	code: "コード",
	zap: "稲妻",
	flame: "炎",
	globe: "地球",
	lock: "鍵",
	eye: "目",
} as const
export type AvatarScope = "self" | "wearable" | "none"
export const DEFAULT_AVATAR_SCOPE: AvatarScope = "wearable"
export interface Definition {
	id: string
	name: string
	icon?: string
	avatarScope?: AvatarScope
}
export interface Avatar extends Definition {
	aliases: string[]
	productId: string | null
}

export interface Folder {
	id: string
	name: string
	parentId: string | null
	icon: string
}

export interface IndexFile {
	url: string
	fileId: string
	sha256: string
	name?: string
}
export interface IndexRelease {
	version: string
	manifest: VpmManifest
	files: IndexFile[]
	blocked: string | null
	removed: boolean
	ready: boolean
	alcom: boolean
	placement: Placement | null
	license: License | null
	contents: ReleaseFile[]
}
export interface IndexSource {
	packageId: string
	productId: string
	url: string
	name: string
	author: string
	fingerprint: string
	fetchedAt: string
	error: string | null
	releases: IndexRelease[]
}
export interface Offer {
	packageId: string
	name: string
	author: string
	url: string
	host: string
	fingerprint: string
	item: { name: string; shop: string } | null
	before: { url: string; fingerprint: string } | null
	conflict: string | null
}
export interface OfferCheck {
	name: string
	author: string
	versions: number
	latest: string | null
	sources: MigrationSource[]
}
export interface MigrationSource {
	packageId: string
	name: string
	packageName: string
	shop: string
	reason: "id" | "file" | "item" | null
}

export interface NameConflict {
	productId: string
	name: string
	vpmName: string
	version: string
	repository: { key: string; name: string; version: string }
	confirmed: boolean
}

export interface SellerProfile {
	name: string
	author: string
	prefix: string
	url: string
	output: string
}
export interface SellerKey {
	id: string
	name: string
	fingerprint: string
	uses: number
	backedUpAt: string | null
	createdAt: string
}
export interface SellerFile {
	sha256: string
	name: string
	url: string
	saved: boolean
}
export interface SellerVersion {
	id: string
	version: string
	description: string
	deps: Record<string, string>
	files: SellerFile[]
	state: "draft" | "published" | "withdrawn"
	checking: boolean
	problems: string[]
	unlinked: string | null
	placement: Placement | null
	license: License | null
	createdAt: string
	publishedAt: string | null
}
export type SellerState = "draft" | "ready" | "card" | "exported"
export interface SellerVariant {
	id: string
	itemId: string
	name: string
	slug: string
	packageId: string
	url: string
	customUrl: string | null
	keyId: string | null
	usedKeyId: string | null
	avatars: string[]
	state: SellerState
	problems: string[]
	exportedAt: string | null
	cardSaved: boolean
	moved: string[]
	versions: SellerVersion[]
}
export interface SellerItem {
	id: string
	name: string
	slug: string
	keyId: string | null
	boothItemId: string | null
	category: string
	tags: string[]
	adult: boolean
	thumbnail: string | null
	variants: SellerVariant[]
}
export interface SellerData {
	profile: SellerProfile | null
	page: boolean
	shopKeyId: string | null
	keys: SellerKey[]
	items: SellerItem[]
	pending: number
	hosting: HostingState | null
	hostingAvailable: boolean
}
export interface HostingState {
	accountId: string | null
	accountName: string | null
	subdomain: string | null
	worker: string | null
	url: string | null
	active: boolean
}
export const WORKER_NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
export const workersUrl = (worker: string, subdomain: string): string => `https://${worker}.${subdomain}.workers.dev/`
export interface HostingAccount {
	id: string
	name: string
	subdomain: string | null
}
export interface ExportResult {
	variants: { id: string; name: string; change: "first" | "update" | "replace" }[]
	folder: string | null
	pageKept: boolean
	moved: number
	hosted: { ok: boolean; message: string | null } | null
}
export interface PublicCheck {
	result: "same" | "old" | "different" | "missing" | "error"
	message: string
}
export interface Waiting {
	key: string
	packageId: string
	name: string
	version: string
	total: number
	received: number
	current: string | null
	error: string | null
}
export interface BuildProgress {
	label: string
	percent: number
	seq: number
	lines: string[]
}
export interface Settings {
	moveDownloads: boolean
	blurAdult: boolean
	remindDays: number
	seller: boolean
	checkUpdates: boolean
	autoScan: boolean
	motions: MotionLayout
}

export interface MotionLayout {
	order: string[]
	hidden: string[]
}
export interface OwnMotion {
	id: string
	name: string
	still: boolean
}
export interface PackedRecording {
	roles: string[]
	limbs: Record<string, number[]>
	length: number
	frames: number
	data: string
}

export function isNewer(latest: string, current: string): boolean {
	const [a, b] = [latest, current].map((v) => v.split(".").map(Number))
	for (let i = 0; i < 3; i++) if (a![i] !== b![i]) return a![i]! > b![i]!
	return false
}

export interface ReleaseNote {
	version: string
	date: string | null
	notes: string | null
}

export interface UpdateInfo {
	latest: string | null
	newer: boolean
	releases: ReleaseNote[]
}

export const LINKS = {
	author: "https://dev.w1loh.com",
	mail: "mailto:dev@w1loh.com",
	mixi2: "https://mixi.social/@w1loh",
	home: "https://avatance.w1loh.com/",
	manual: "https://avatance.w1loh.com/guide/",
	github: "https://github.com/w1loh/avatance",
	mit: "https://github.com/w1loh/avatance/blob/main/LICENSE",
}

export interface LicenseList {
	components: { name: string; version: string; license: string; url: string; text: number }[]
	texts: string[]
}

export interface AlcomOverview {
	fetchedAt: string | null
	shops: {
		shop: string
		products: number
		id: string | null
		enabled: boolean
		registered: boolean
		fetchedAt: string | null
	}[]
	packages: { id: string; displayName: string; version: string; source: string; pending: boolean }[]
}

export const DOMAINS = ["library", "indexes", "projects", "seller", "settings"] as const
export type Domain = (typeof DOMAINS)[number]
export type Revisions = Record<Domain, number>

export type Reveal = { hashes: string[]; release: boolean } | { productId: string }

export interface Pulse {
	revisions: Revisions
	waiting: Waiting[]
	reveal: Reveal | null
	silent: boolean
}

export interface SetItem {
	productId: string
	releaseId: string | null
	entries: string[]
}
export interface SetSummary {
	id: string
	name: string
	count: number
}
export interface AssetSet extends SetSummary {
	note: string
	items: SetItem[]
}

export interface ExcludedItem {
	itemId: string
	name: string
	shop: string
}

export type BackupKind = "daily" | "update" | "restore"
export interface Backup {
	name: string
	kind: BackupKind
	createdAt: string
	products: number | null
}
export interface RestoreResult {
	missing: number
}
export interface AppState {
	revisions: Revisions
	products: ProductSummary[]
	folders: Folder[]
	sets: SetSummary[]
	categories: Definition[]
	tags: Definition[]
	inbox: InboxFile[]
	avatars: Avatar[]
	motions: OwnMotion[]
	indexes: IndexSource[]
	offers: Offer[]
	waiting: Waiting[]
	settings: Settings
	conflicts: NameConflict[]
	extension: { pairedAt: string } | null
	excluded: ExcludedItem[]
}
