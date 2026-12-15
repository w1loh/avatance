import { randomBytes } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import { AVATARS, findAvatar } from "@avatance/shared"
import { FAVORITES } from "../../shared/types"
import { VpmManifest } from "./inspect"
import { CATEGORIES, INDEXES } from "./schema"

export const LEGACY: (string | ((db: DatabaseSync) => void))[] = [
	`
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE folders (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE
) STRICT;
CREATE TABLE products (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('manual', 'indexed')),
  name TEXT NOT NULL, shop TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
  booth_item_id TEXT UNIQUE, folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '', adult INTEGER NOT NULL DEFAULT 0, thumbnail TEXT,
  published INTEGER NOT NULL DEFAULT 0, ignored INTEGER NOT NULL DEFAULT 0,
  checked_at TEXT, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE TABLE product_tags (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, tag TEXT NOT NULL,
  PRIMARY KEY (product_id, tag)
) STRICT;
CREATE TABLE packages (
  id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL, vpm_name TEXT NOT NULL UNIQUE,
  published INTEGER NOT NULL DEFAULT 1, shared INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE package_avatars (
  package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE, avatar TEXT NOT NULL,
  PRIMARY KEY (package_id, avatar)
) STRICT;
CREATE TABLE avatar_products (
  avatar TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE
) STRICT;
CREATE TABLE source_files (
  hash TEXT PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL,
  booth_item_id TEXT, inspection TEXT NOT NULL, ignored INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE releases (
  id TEXT PRIMARY KEY, package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  label TEXT NOT NULL, version TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('draft', 'finalized')),
  revision INTEGER NOT NULL DEFAULT 0, deps TEXT NOT NULL DEFAULT '{}',
  built_sha256 TEXT, built_error TEXT,
  created_at TEXT NOT NULL, finalized_at TEXT, deleted_at TEXT
) STRICT;
CREATE UNIQUE INDEX releases_version ON releases(package_id, version) WHERE state = 'finalized';
CREATE TABLE release_files (
  release_id TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  hash TEXT NOT NULL REFERENCES source_files(hash),
  kind TEXT NOT NULL CHECK (kind IN ('unity', 'archive')),
  entries TEXT, position INTEGER NOT NULL,
  PRIMARY KEY (release_id, hash)
) STRICT;
CREATE INDEX release_files_hash ON release_files(hash);
CREATE TABLE booth_files (
  file_id TEXT PRIMARY KEY, item_id TEXT, name TEXT NOT NULL, hash TEXT,
  first_seen TEXT NOT NULL, is_new INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX booth_files_item ON booth_files(item_id);
CREATE TABLE indexes (
  id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, name TEXT NOT NULL, author TEXT NOT NULL DEFAULT '',
  fetched_at TEXT, error TEXT
) STRICT;
CREATE TABLE index_releases (
  index_id TEXT NOT NULL REFERENCES indexes(id) ON DELETE CASCADE,
  vpm_name TEXT NOT NULL, version TEXT NOT NULL, manifest TEXT NOT NULL, files TEXT NOT NULL,
  blocked TEXT, removed INTEGER NOT NULL DEFAULT 0, notified INTEGER NOT NULL DEFAULT 0, first_seen TEXT NOT NULL,
  PRIMARY KEY (index_id, vpm_name, version)
) STRICT;
CREATE TABLE index_packages (
  vpm_name TEXT PRIMARY KEY, index_id TEXT NOT NULL REFERENCES indexes(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE
) STRICT;
CREATE TABLE seller_releases (
  vpm_name TEXT NOT NULL, version TEXT NOT NULL, manifest TEXT NOT NULL, files TEXT NOT NULL, created_at TEXT NOT NULL,
  PRIMARY KEY (vpm_name, version)
) STRICT;
`,
	`
ALTER TABLE products ADD COLUMN category TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN details TEXT;
`,
	`
ALTER TABLE products ADD COLUMN registered INTEGER NOT NULL DEFAULT 1;
UPDATE products SET registered = 0 WHERE kind = 'manual' AND booth_item_id IS NOT NULL
  AND folder_id IS NULL AND note = '' AND published = 0 AND deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM product_tags WHERE product_id = products.id)
  AND NOT EXISTS (SELECT 1 FROM packages WHERE product_id = products.id)
  AND EXISTS (SELECT 1 FROM source_files WHERE booth_item_id = products.booth_item_id);
UPDATE releases SET built_error = REPLACE(built_error, 'スクリプトを含むため、ALCOM での公開は不可能です', 'プログラムを含む素材のため、ALCOM への連携は不可能です') WHERE built_error IS NOT NULL;
`,
	`
CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, source TEXT, position INTEGER NOT NULL) STRICT;
INSERT INTO categories VALUES ${CATEGORIES.map((c) => `('${c.id}', '${c.name}', '${c.source}', ${c.position})`).join(", ")};
INSERT INTO categories SELECT lower(hex(randomblob(8))), category, category, 100 FROM products
  WHERE category <> '' AND category NOT IN (SELECT source FROM categories UNION SELECT name FROM categories) GROUP BY category;
ALTER TABLE products ADD COLUMN category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;
UPDATE products SET category_id = (SELECT id FROM categories c WHERE products.category IN (c.source, c.name));
ALTER TABLE products DROP COLUMN category;
CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE) STRICT;
INSERT INTO tags SELECT lower(hex(randomblob(8))), tag FROM product_tags GROUP BY tag;
ALTER TABLE product_tags RENAME TO old_tags;
CREATE TABLE product_tags (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, tag_id)
) STRICT;
INSERT INTO product_tags SELECT o.product_id, t.id FROM old_tags o JOIN tags t ON t.name = o.tag;
DROP TABLE old_tags;
`,
	migrateAvatars,
	`
ALTER TABLE folders ADD COLUMN icon TEXT NOT NULL DEFAULT 'folder';
ALTER TABLE tags ADD COLUMN icon TEXT NOT NULL DEFAULT 'tag';
INSERT INTO folders VALUES ('${FAVORITES}', 'お気に入り', NULL, 'star');
CREATE TEMP TABLE same AS SELECT id FROM folders WHERE name = 'お気に入り' AND parent_id IS NULL AND id <> '${FAVORITES}';
UPDATE products SET folder_id = '${FAVORITES}' WHERE folder_id IN (SELECT id FROM same);
UPDATE folders SET parent_id = '${FAVORITES}' WHERE parent_id IN (SELECT id FROM same);
DELETE FROM folders WHERE id IN (SELECT id FROM same);
DROP TABLE same;
`,
	`
CREATE TABLE shop_repositories (
  id TEXT PRIMARY KEY, shop TEXT NOT NULL UNIQUE, enabled INTEGER NOT NULL, requests INTEGER NOT NULL DEFAULT 0, fetched_at TEXT
) STRICT;
`,
	`
ALTER TABLE source_files ADD COLUMN indexed INTEGER NOT NULL DEFAULT 0;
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
`,
	cleanManifests,
	`
DROP TABLE seller_releases;
DELETE FROM products WHERE kind = 'indexed';
DROP TABLE index_packages;
DROP TABLE index_releases;
DROP TABLE indexes;
CREATE TABLE indexes (
  package_id TEXT PRIMARY KEY, product_id TEXT NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE, url TEXT NOT NULL UNIQUE, public_key TEXT NOT NULL,
  sequence INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, author TEXT NOT NULL, fetched_at TEXT, error TEXT
) STRICT;
CREATE TABLE index_releases (
  package_id TEXT NOT NULL REFERENCES indexes(package_id) ON DELETE CASCADE, version TEXT NOT NULL, manifest TEXT NOT NULL, files TEXT NOT NULL,
  blocked TEXT, removed INTEGER NOT NULL DEFAULT 0, notified INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (package_id, version)
) STRICT;
CREATE TABLE product_avatars (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, avatar_id TEXT NOT NULL REFERENCES avatars(id) ON DELETE CASCADE, PRIMARY KEY (product_id, avatar_id)
) STRICT;
ALTER TABLE packages ADD COLUMN migrated_to TEXT REFERENCES products(id) ON DELETE SET NULL;
CREATE TABLE offers (package_id TEXT PRIMARY KEY, card TEXT NOT NULL, item_id TEXT, item_name TEXT, shop TEXT, created_at TEXT NOT NULL) STRICT;
CREATE TABLE seller_keys (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, public_key TEXT NOT NULL UNIQUE, secret TEXT NOT NULL, backed_up_at TEXT, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE seller_items (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, key_id TEXT REFERENCES seller_keys(id), booth_item_id TEXT, category TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]', adult INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
) STRICT;
CREATE TABLE seller_variants (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL REFERENCES seller_items(id) ON DELETE CASCADE, name TEXT NOT NULL, slug TEXT NOT NULL,
  package_id TEXT NOT NULL UNIQUE, url TEXT, key_id TEXT REFERENCES seller_keys(id), avatars TEXT NOT NULL DEFAULT '[]', envelope TEXT, digest TEXT, sequence INTEGER NOT NULL DEFAULT 0,
  exported_at TEXT, card TEXT, places TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, UNIQUE (item_id, slug)
) STRICT;
CREATE TABLE seller_versions (
  id TEXT PRIMARY KEY, variant_id TEXT NOT NULL REFERENCES seller_variants(id) ON DELETE CASCADE, version TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', deps TEXT NOT NULL DEFAULT '{}', files TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL CHECK (state IN ('draft', 'published', 'withdrawn')),
  checked TEXT, error TEXT, created_at TEXT NOT NULL, published_at TEXT
) STRICT;
`,
	`
ALTER TABLE products ADD COLUMN own_thumbnail INTEGER NOT NULL DEFAULT 0;
ALTER TABLE indexes ADD COLUMN image TEXT;
ALTER TABLE indexes ADD COLUMN applied_image TEXT;
ALTER TABLE seller_items ADD COLUMN thumbnail TEXT;
ALTER TABLE seller_variants ADD COLUMN thumbnail TEXT;
ALTER TABLE seller_variants ADD COLUMN exported_thumbnail TEXT;
CREATE TABLE seller_images (sha256 TEXT PRIMARY KEY, data BLOB NOT NULL) STRICT;
`,
	`
CREATE INDEX packages_product ON packages(product_id);
CREATE INDEX releases_package ON releases(package_id);
CREATE INDEX booth_files_name ON booth_files(name);
CREATE INDEX seller_versions_variant ON seller_versions(variant_id);
`,
	`
UPDATE seller_items SET thumbnail = (SELECT thumbnail FROM seller_variants WHERE item_id = seller_items.id AND thumbnail IS NOT NULL ORDER BY created_at, rowid LIMIT 1) WHERE thumbnail IS NULL;
ALTER TABLE seller_variants DROP COLUMN thumbnail;
`,
	`
ALTER TABLE seller_versions ADD COLUMN unlinked TEXT;
ALTER TABLE index_releases ADD COLUMN alcom INTEGER NOT NULL DEFAULT 1;
UPDATE seller_versions SET checked = NULL, error = NULL WHERE state = 'draft';
`,
]

function cleanManifests(db: DatabaseSync): void {
	const files = db.prepare("SELECT hash, inspection FROM source_files").all() as {
		hash: string
		inspection: string
	}[]
	for (const { hash, inspection } of files) {
		const value = JSON.parse(inspection)
		if (!value.vpm) continue
		db.prepare("UPDATE source_files SET inspection = ? WHERE hash = ?").run(
			JSON.stringify({ ...value, vpm: VpmManifest.safeParse(value.vpm).data ?? null }),
			hash,
		)
	}
	const releases = db.prepare("SELECT rowid id, manifest FROM index_releases").all() as {
		id: number
		manifest: string
	}[]
	for (const { id, manifest } of releases) {
		const { data } = VpmManifest.safeParse(JSON.parse(manifest))
		if (data) db.prepare("UPDATE index_releases SET manifest = ? WHERE rowid = ?").run(JSON.stringify(data), id)
		else db.prepare("DELETE FROM index_releases WHERE rowid = ?").run(id)
	}
}

function migrateAvatars(db: DatabaseSync): void {
	db.exec(`
    CREATE TABLE avatars (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, aliases TEXT NOT NULL DEFAULT '[]', position INTEGER NOT NULL) STRICT;
    ALTER TABLE package_avatars RENAME TO old_package_avatars;
    ALTER TABLE avatar_products RENAME TO old_avatar_products;
    CREATE TABLE package_avatars (
      package_id TEXT NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
      avatar_id TEXT NOT NULL REFERENCES avatars(id) ON DELETE CASCADE,
      PRIMARY KEY (package_id, avatar_id)
    ) STRICT;
    CREATE TABLE avatar_products (
      avatar_id TEXT PRIMARY KEY REFERENCES avatars(id) ON DELETE CASCADE,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE
    ) STRICT;
  `)
	const insert = db.prepare("INSERT INTO avatars VALUES (?, ?, ?, ?)")
	const dictionary = AVATARS.map((avatar, i) => ({
		...avatar,
		id: randomBytes(8).toString("hex"),
		position: i ? i + 100 : 0,
	}))
	const used = db
		.prepare("SELECT avatar FROM old_package_avatars UNION SELECT avatar FROM old_avatar_products")
		.all() as { avatar: string }[]
	const ids = new Map<string, string>()
	for (const { avatar: name } of used) {
		let entry = findAvatar(name, dictionary)
		if (!entry) dictionary.push((entry = { name, aliases: [], id: randomBytes(8).toString("hex"), position: 1 }))
		ids.set(name, entry.id)
	}
	for (const { id, name, aliases, position } of dictionary) insert.run(id, name, JSON.stringify(aliases), position)
	for (const [name, id] of ids) {
		db.prepare(
			"INSERT OR IGNORE INTO package_avatars SELECT package_id, ? FROM old_package_avatars WHERE avatar = ?",
		).run(id, name)
		db.prepare(
			"INSERT OR IGNORE INTO avatar_products SELECT ?, product_id FROM old_avatar_products WHERE avatar = ?",
		).run(id, name)
	}
	db.exec("DROP TABLE old_package_avatars; DROP TABLE old_avatar_products;")
}

export function upgradeLegacy(db: DatabaseSync, from: number, to = LEGACY.length): void {
	for (let i = from; i < to; i++) {
		const step = LEGACY[i]!
		if (typeof step === "string") db.exec(step)
		else step(db)
		db.exec(`PRAGMA user_version = ${i + 1}`)
	}
}

export function convertLegacy(db: DatabaseSync, from: number): void {
	upgradeLegacy(db, from)
	db.exec(INDEXES)
}
