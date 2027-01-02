import { randomBytes } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import { AVATARS, avatarKey, findAvatar } from "@avatance/shared"
import { type AvatarScope, DEFAULT_AVATAR_SCOPE, FAVORITES } from "../../shared/types"
import { dropRevisionTriggers, syncRevisionTriggers } from "./revisions"

export const CATEGORIES = (
	[
		["アバター", "3Dキャラクター", "self"],
		["衣装", "3D衣装", "wearable"],
		["髪型", "3D髪型", "wearable"],
		["装飾品", "3D装飾品", "wearable"],
		["靴", "3D靴", "wearable"],
		["小道具", "3D小道具", "wearable"],
		["テクスチャ", "3Dテクスチャ", "wearable"],
		["ツール・システム", "3Dツール・システム", "none"],
		["モーション・アニメーション", "3Dモーション・アニメーション", "none"],
		["環境・ワールド", "3D環境・ワールド", "none"],
		["その他", "3Dモデル（その他）", "wearable"],
	] as [string, string, AvatarScope][]
).map(([name, source, avatarScope], i) => ({
	id: String(i + 1).padStart(16, "0"),
	name,
	source,
	avatarScope,
	position: i + 1,
}))

export const INDEXES = `
CREATE INDEX folders_parent ON folders(parent_id);
CREATE INDEX products_folder ON products(folder_id);
CREATE INDEX products_category ON products(category_id);
CREATE INDEX product_tags_tag ON product_tags(tag_id);
CREATE INDEX package_avatars_avatar ON package_avatars(avatar_id);
CREATE INDEX product_avatars_avatar ON product_avatars(avatar_id);
CREATE INDEX avatar_products_product ON avatar_products(product_id);
CREATE INDEX packages_migrated ON packages(migrated_to);
CREATE INDEX source_files_item ON source_files(booth_item_id);
CREATE INDEX seller_items_key ON seller_items(key_id);
CREATE INDEX seller_variants_key ON seller_variants(key_id);
`

const SCHEMA = `
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

CREATE TABLE folders (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  icon TEXT NOT NULL DEFAULT 'folder'
) STRICT;
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, source TEXT, position INTEGER NOT NULL) STRICT;
CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, icon TEXT NOT NULL DEFAULT 'tag') STRICT;
CREATE TABLE avatars (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, aliases TEXT NOT NULL DEFAULT '[]', position INTEGER NOT NULL) STRICT;

CREATE TABLE products (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('manual', 'indexed')),
  name TEXT NOT NULL, shop TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', booth_item_id TEXT UNIQUE,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL, category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '', adult INTEGER NOT NULL DEFAULT 0, details TEXT,
  thumbnail TEXT, own_thumbnail INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0, ignored INTEGER NOT NULL DEFAULT 0, registered INTEGER NOT NULL DEFAULT 1,
  checked_at TEXT, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE TABLE product_tags (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, tag_id)
) STRICT;
CREATE TABLE product_avatars (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  avatar_id TEXT NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, avatar_id)
) STRICT;
CREATE TABLE avatar_products (
  avatar_id TEXT PRIMARY KEY REFERENCES avatars(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE
) STRICT;

CREATE TABLE packages (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL, vpm_name TEXT NOT NULL UNIQUE,
  published INTEGER NOT NULL DEFAULT 1, shared INTEGER NOT NULL DEFAULT 0,
  migrated_to TEXT REFERENCES products(id) ON DELETE SET NULL, created_at TEXT NOT NULL
) STRICT;
CREATE INDEX packages_product ON packages(product_id);
CREATE TABLE package_avatars (
  package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  avatar_id TEXT NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
  PRIMARY KEY (package_id, avatar_id)
) STRICT;

CREATE TABLE source_files (
  hash TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL, booth_item_id TEXT, inspection TEXT NOT NULL,
  ignored INTEGER NOT NULL DEFAULT 0, indexed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE releases (
  id TEXT PRIMARY KEY, package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  label TEXT NOT NULL, version TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('draft', 'finalized')),
  revision INTEGER NOT NULL DEFAULT 0, deps TEXT NOT NULL DEFAULT '{}', built_sha256 TEXT, built_error TEXT,
  created_at TEXT NOT NULL, finalized_at TEXT, deleted_at TEXT
) STRICT;
CREATE UNIQUE INDEX releases_version ON releases(package_id, version) WHERE state = 'finalized';
CREATE INDEX releases_package ON releases(package_id);
CREATE TABLE release_files (
  release_id TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  hash TEXT NOT NULL REFERENCES source_files(hash),
  kind TEXT NOT NULL CHECK (kind IN ('unity', 'archive')), entries TEXT, position INTEGER NOT NULL,
  PRIMARY KEY (release_id, hash)
) STRICT;
CREATE INDEX release_files_hash ON release_files(hash);
CREATE TABLE booth_files (
  file_id TEXT PRIMARY KEY, item_id TEXT, name TEXT NOT NULL, hash TEXT, first_seen TEXT NOT NULL, is_new INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX booth_files_item ON booth_files(item_id);
CREATE INDEX booth_files_name ON booth_files(name);
CREATE TABLE shop_repositories (
  id TEXT PRIMARY KEY, shop TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL, requests INTEGER NOT NULL DEFAULT 0, fetched_at TEXT
) STRICT;

CREATE TABLE indexes (
  package_id TEXT PRIMARY KEY, product_id TEXT NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  url TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL, sequence INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL, author TEXT NOT NULL, image TEXT, applied_image TEXT, fetched_at TEXT, error TEXT
) STRICT;
CREATE TABLE index_releases (
  package_id TEXT NOT NULL REFERENCES indexes(package_id) ON DELETE CASCADE, version TEXT NOT NULL,
  manifest TEXT NOT NULL, files TEXT NOT NULL, blocked TEXT, removed INTEGER NOT NULL DEFAULT 0,
  notified INTEGER NOT NULL DEFAULT 0, alcom INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (package_id, version)
) STRICT;
CREATE TABLE offers (
  package_id TEXT PRIMARY KEY, card TEXT NOT NULL, item_id TEXT, item_name TEXT, shop TEXT, created_at TEXT NOT NULL
) STRICT;

CREATE TABLE asset_index (
  hash TEXT NOT NULL REFERENCES source_files(hash) ON DELETE CASCADE, entry TEXT NOT NULL, guid TEXT NOT NULL,
  path TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  PRIMARY KEY (hash, entry, guid)
) STRICT;
CREATE TABLE projects (id TEXT PRIMARY KEY, path TEXT NOT NULL, manual INTEGER NOT NULL DEFAULT 0, scan TEXT, scanned_at TEXT) STRICT;
CREATE TABLE project_files (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, path TEXT NOT NULL,
  size INTEGER NOT NULL, mtime INTEGER NOT NULL, sha256 TEXT NOT NULL,
  PRIMARY KEY (project_id, path)
) STRICT;

CREATE TABLE seller_keys (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, public_key TEXT NOT NULL UNIQUE, secret TEXT NOT NULL, backed_up_at TEXT, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE seller_items (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, key_id TEXT REFERENCES seller_keys(id),
  booth_item_id TEXT, category TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '[]', adult INTEGER NOT NULL DEFAULT 0,
  thumbnail TEXT, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE seller_variants (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES seller_items(id) ON DELETE CASCADE, name TEXT NOT NULL, slug TEXT NOT NULL,
  package_id TEXT NOT NULL UNIQUE, url TEXT, key_id TEXT REFERENCES seller_keys(id), avatars TEXT NOT NULL DEFAULT '[]',
  envelope TEXT, digest TEXT, sequence INTEGER NOT NULL DEFAULT 0, exported_at TEXT, exported_thumbnail TEXT,
  card TEXT, places TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL,
  UNIQUE (item_id, slug)
) STRICT;
CREATE TABLE seller_versions (
  id TEXT PRIMARY KEY, variant_id TEXT NOT NULL REFERENCES seller_variants(id) ON DELETE CASCADE, version TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', deps TEXT NOT NULL DEFAULT '{}', files TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL CHECK (state IN ('draft', 'published', 'withdrawn')),
  checked TEXT, error TEXT, unlinked TEXT, created_at TEXT NOT NULL, published_at TEXT
) STRICT;
CREATE INDEX seller_versions_variant ON seller_versions(variant_id);
CREATE TABLE seller_images (sha256 TEXT PRIMARY KEY, data BLOB NOT NULL) STRICT;
`

export function create(db: DatabaseSync): void {
	db.exec(SCHEMA + INDEXES)
	const category = db.prepare("INSERT INTO categories (id, name, source, position) VALUES (?, ?, ?, ?)")
	for (const c of CATEGORIES) category.run(c.id, c.name, c.source, c.position)
	db.prepare("INSERT INTO folders (id, name, icon) VALUES (?, 'お気に入り', 'star')").run(FAVORITES)
	const avatar = db.prepare("INSERT INTO avatars (id, name, aliases, position) VALUES (?, ?, ?, ?)")
	AVATARS.forEach(({ name, aliases }, i) =>
		avatar.run(randomBytes(8).toString("hex"), name, JSON.stringify(aliases), i ? i + 100 : 0),
	)
}

export function addPlacement(db: DatabaseSync): void {
	db.exec(`
ALTER TABLE seller_versions ADD COLUMN placement TEXT CHECK (placement IN ('packages', 'assets', 'assets-only'));
ALTER TABLE index_releases ADD COLUMN placement TEXT;
UPDATE index_releases SET placement = 'assets-only' WHERE alcom = 0;
`)
}

export function addFingerprint(db: DatabaseSync): void {
	db.exec(`
ALTER TABLE index_releases ADD COLUMN fingerprint TEXT;
ALTER TABLE seller_versions ADD COLUMN fingerprint TEXT;
`)
}

export function addProjectAssets(db: DatabaseSync): void {
	db.exec(`
CREATE TABLE project_assets (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, package_id TEXT NOT NULL, path TEXT NOT NULL,
  guid TEXT NOT NULL, size INTEGER NOT NULL, state TEXT NOT NULL CHECK (state IN ('same', 'changed', 'mixed', 'missing')),
  PRIMARY KEY (project_id, path)
) STRICT;
CREATE INDEX project_assets_package ON project_assets(project_id, package_id);
`)
}

export function addBoothItems(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec(`
CREATE TABLE booth_items (
  item_id TEXT PRIMARY KEY, name TEXT NOT NULL, shop TEXT NOT NULL DEFAULT '', details TEXT, thumbnail TEXT,
  ignored INTEGER NOT NULL DEFAULT 0, checked_at TEXT, created_at TEXT NOT NULL
) STRICT;
CREATE TEMP TABLE moved AS SELECT id FROM products d
  WHERE booth_item_id IS NOT NULL AND kind = 'manual' AND (registered = 0 OR ignored = 1)
  AND (deleted_at IS NULL OR ignored = 1) AND NOT EXISTS (SELECT 1 FROM packages WHERE product_id = d.id);
INSERT OR IGNORE INTO booth_items (item_id, name, shop, details, thumbnail, ignored, checked_at, created_at)
  SELECT booth_item_id, name, shop, details, thumbnail, ignored, checked_at, created_at FROM products
  WHERE id IN (SELECT id FROM moved) ORDER BY ignored DESC;
DELETE FROM products WHERE id IN (SELECT id FROM moved);
DROP TABLE moved;
ALTER TABLE products DROP COLUMN ignored;
ALTER TABLE products DROP COLUMN registered;
`)
	syncRevisionTriggers(db)
}

export function addProjectItems(db: DatabaseSync): void {
	db.exec(`
CREATE TABLE project_items (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, package_id TEXT NOT NULL,
  place TEXT NOT NULL CHECK (place IN ('assets', 'packages'))
) STRICT;
CREATE INDEX project_items_project ON project_items(project_id);
CREATE INDEX project_items_package ON project_items(package_id);
`)
	const insert = db.prepare("INSERT INTO project_items (project_id, package_id, place) VALUES (?, ?, ?)")
	for (const { id, scan } of db.prepare("SELECT id, scan FROM projects WHERE scan IS NOT NULL").all()) {
		const { items = [], packages = [] } = JSON.parse(scan as string) as {
			items?: { packageId: string }[]
			packages?: { name: string }[]
		}
		for (const item of items) insert.run(id as string, item.packageId, "assets")
		for (const pkg of packages) insert.run(id as string, pkg.name, "packages")
	}
}

export function addLicenses(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec(`
ALTER TABLE seller_versions ADD COLUMN license TEXT;
ALTER TABLE index_releases ADD COLUMN license TEXT;
UPDATE source_files SET inspection = json_set(inspection, '$.license', json('null'))
  WHERE NOT EXISTS (SELECT 1 FROM json_each(inspection, '$.docs') WHERE lower(value) LIKE '%.pdf');
`)
	syncRevisionTriggers(db)
}

export function rereadLicenses(db: DatabaseSync): void {
	db.exec(`UPDATE source_files SET inspection = json_remove(inspection, '$.license')
  WHERE json_type(inspection, '$.license') = 'null'
    AND (lower(name) LIKE '%.pdf' OR json_array_length(inspection, '$.unityPackages') > 0)`)
}

export function addProjectMarks(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec(`
ALTER TABLE projects ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN note TEXT NOT NULL DEFAULT '';
`)
	syncRevisionTriggers(db)
}

export function addCreditExtras(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec("ALTER TABLE projects ADD COLUMN credit_extras TEXT NOT NULL DEFAULT '[]'")
	syncRevisionTriggers(db)
}

export function addPrograms(db: DatabaseSync): void {
	db.exec(`
CREATE TABLE programs (sha256 TEXT PRIMARY KEY, auto TEXT NOT NULL, powers TEXT NOT NULL) STRICT;
UPDATE source_files SET indexed = 0 WHERE hash IN (SELECT hash FROM asset_index WHERE path LIKE '%.cs');
`)
}

export function addMotions(db: DatabaseSync): void {
	db.exec(
		"CREATE TABLE motions (id TEXT PRIMARY KEY, name TEXT NOT NULL, still INTEGER NOT NULL, recording TEXT NOT NULL) STRICT;",
	)
	syncRevisionTriggers(db)
}

export function addSets(db: DatabaseSync): void {
	db.exec(`
CREATE TABLE sets (id TEXT PRIMARY KEY, name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL) STRICT;
CREATE TABLE set_items (
  set_id TEXT NOT NULL REFERENCES sets(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  release_id TEXT, entries TEXT NOT NULL DEFAULT '[]', position INTEGER NOT NULL,
  PRIMARY KEY (set_id, product_id)
) STRICT;
CREATE INDEX set_items_product ON set_items(product_id);
`)
	syncRevisionTriggers(db)
}

export function addAvatarScope(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec(
		`ALTER TABLE categories ADD COLUMN avatar_scope TEXT NOT NULL DEFAULT '${DEFAULT_AVATAR_SCOPE}' CHECK (avatar_scope IN ('self', 'wearable', 'none'))`,
	)
	const update = db.prepare("UPDATE categories SET avatar_scope = ? WHERE id = ?")
	for (const c of CATEGORIES) update.run(c.avatarScope, c.id)
	syncRevisionTriggers(db)
}

export function addHidden(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec("ALTER TABLE products ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0")
	syncRevisionTriggers(db)
}

const ADDED_AVATARS = new Set(["りとり", "コトカ", "連翹", "セレスト", "ネモフィラ", "Azure", "シュティーアー"])

export function addAvatars(db: DatabaseSync): void {
	const known = db
		.prepare("SELECT id, name, aliases FROM avatars")
		.all()
		.map((a) => ({
			id: a.id as string,
			name: a.name as string,
			aliases: JSON.parse(a.aliases as string) as string[],
		}))
	const keys = new Set(known.flatMap(({ name, aliases }) => [name, ...aliases].map(avatarKey)))
	const insert = db.prepare("INSERT INTO avatars (id, name, aliases, position) VALUES (?, ?, ?, ?)")
	const update = db.prepare("UPDATE avatars SET aliases = ? WHERE id = ?")
	for (const [i, { name, aliases }] of AVATARS.entries()) {
		if (!ADDED_AVATARS.has(name)) continue
		const same = [name, ...aliases].map((text) => findAvatar(text, known)).find(Boolean)
		const fresh = (same ? [name, ...aliases] : aliases).filter((text) => !keys.has(avatarKey(text)))
		if (!same) insert.run(randomBytes(8).toString("hex"), name, JSON.stringify(fresh), i + 100)
		else if (fresh.length) update.run(JSON.stringify([...same.aliases, ...fresh]), same.id)
	}
}

export function addSceneAvatars(db: DatabaseSync): void {
	db.exec(`
CREATE TABLE project_avatars (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, key TEXT NOT NULL,
  name TEXT NOT NULL, scene TEXT NOT NULL, active INTEGER NOT NULL, position INTEGER NOT NULL,
  saved INTEGER NOT NULL, picture TEXT, pictured INTEGER,
  PRIMARY KEY (project_id, key)
) STRICT;
`)
	syncRevisionTriggers(db)
}

export function addPictureVersion(db: DatabaseSync): void {
	db.exec("ALTER TABLE project_avatars ADD COLUMN drawn_by TEXT")
}

export function addProjectCovers(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec(`
ALTER TABLE projects ADD COLUMN cover TEXT;
ALTER TABLE project_avatars ADD COLUMN face TEXT;
ALTER TABLE project_avatars ADD COLUMN load TEXT;
UPDATE project_avatars SET drawn_by = NULL;
`)
	syncRevisionTriggers(db)
}

export function addMistaken(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec("ALTER TABLE projects ADD COLUMN mistaken TEXT NOT NULL DEFAULT '[]'")
	syncRevisionTriggers(db)
}

export function addWorldScene(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	db.exec("ALTER TABLE projects ADD COLUMN scene TEXT")
	syncRevisionTriggers(db)
}
