import type { DatabaseSync } from "node:sqlite"
import { DOMAINS, type Domain, type Revisions } from "../../shared/types"

export type Counter = Domain | "browsing"

interface Watch {
	table: string
	domain: Counter
	only?: string[]
	ignore?: string[]
	rows?: string
	changed?: string
}

const BOOKKEEPING_SETTINGS = `$.key NOT IN ('alcomFetchedAt', 'remindedAt') AND $.key NOT LIKE 'inspecting:%'`

const WATCHES: Watch[] = [
	...[
		"folders",
		"categories",
		"tags",
		"avatars",
		"product_tags",
		"product_avatars",
		"avatar_products",
		"sets",
		"set_items",
	].map((table) => ({ table, domain: "library" as const })),
	{ table: "products", domain: "library", ignore: ["checked_at"] },
	{ table: "booth_items", domain: "library", ignore: ["checked_at"] },
	...["packages", "package_avatars", "releases", "release_files"].map((table) => ({
		table,
		domain: "library" as const,
	})),
	{ table: "source_files", domain: "library", ignore: ["indexed"] },
	{ table: "booth_files", domain: "library", only: ["hash"], rows: "$.hash IS NOT NULL" },
	{ table: "products", domain: "browsing", only: ["checked_at"] },
	{ table: "booth_items", domain: "browsing", only: ["checked_at"] },
	{ table: "booth_files", domain: "browsing", ignore: ["hash"] },
	{ table: "indexes", domain: "indexes" },
	{ table: "index_releases", domain: "indexes", ignore: ["notified"] },
	{ table: "offers", domain: "indexes" },
	{
		table: "shop_repositories",
		domain: "indexes",
		changed: "OLD.enabled IS NOT NEW.enabled OR (OLD.requests >= 2) IS NOT (NEW.requests >= 2)",
	},
	{ table: "projects", domain: "projects", ignore: ["credit_extras"] },
	...["project_assets", "project_items", "project_avatars"].map((table) => ({ table, domain: "projects" as const })),
	...["seller_keys", "seller_items", "seller_variants", "seller_images"].map((table) => ({
		table,
		domain: "seller" as const,
	})),
	{ table: "seller_versions", domain: "seller", ignore: ["fingerprint"] },
	{ table: "motions", domain: "settings" },
	{ table: "settings", domain: "settings", rows: BOOKKEEPING_SETTINGS },
	{ table: "settings", domain: "seller", rows: "$.key LIKE 'seller%'" },
]

const columns = (db: DatabaseSync, table: string): string[] =>
	db
		.prepare(`PRAGMA table_info(${table})`)
		.all()
		.map((c) => c.name as string)

export function dropRevisionTriggers(db: DatabaseSync): void {
	for (const { name } of db
		.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'revision_%'")
		.all())
		db.exec(`DROP TRIGGER ${name as string}`)
}

const ADDED_LATER = new Set(["booth_items", "sets", "set_items", "motions", "project_avatars"])

export function syncRevisionTriggers(db: DatabaseSync): void {
	dropRevisionTriggers(db)
	const tables = new Set(
		db
			.prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
			.all()
			.map((t) => t.name as string),
	)
	for (const { table, domain, only, ignore = [], rows, changed } of WATCHES.filter(
		(w) => tables.has(w.table) || !ADDED_LATER.has(w.table),
	)) {
		const bump = `BEGIN UPDATE revisions SET n = n + 1 WHERE domain = '${domain}'; END`
		const on = (row: "NEW" | "OLD") => (rows ? ` WHEN ${rows.replaceAll("$", row)}` : "")
		const watched = (only ?? columns(db, table)).filter((c) => !ignore.includes(c))
		const update = [changed, rows && `${rows.replaceAll("$", "OLD")} OR ${rows.replaceAll("$", "NEW")}`]
			.filter(Boolean)
			.map((c) => `(${c})`)
			.join(" AND ")
		const prefix = `revision_${table}_${domain}`
		db.exec(`
CREATE TRIGGER ${prefix}_insert AFTER INSERT ON ${table}${on("NEW")} ${bump};
CREATE TRIGGER ${prefix}_delete AFTER DELETE ON ${table}${on("OLD")} ${bump};
CREATE TRIGGER ${prefix}_update AFTER UPDATE OF ${watched.join(", ")} ON ${table}${update ? ` WHEN ${update}` : ""} ${bump};
`)
	}
}

export function addRevisions(db: DatabaseSync): void {
	db.exec("CREATE TABLE revisions (domain TEXT PRIMARY KEY, n INTEGER NOT NULL) STRICT;")
	const insert = db.prepare("INSERT INTO revisions (domain, n) VALUES (?, 0)")
	for (const domain of [...DOMAINS, "browsing"]) insert.run(domain)
	syncRevisionTriggers(db)
}

export function readRevisions(rows: { domain: string; n: number }[]): Revisions {
	const revisions = Object.fromEntries(DOMAINS.map((d) => [d, 0])) as Revisions
	for (const { domain, n } of rows) if (domain in revisions) revisions[domain as Domain] = n
	return revisions
}
