import { compareVersions } from "@avatance/shared"
import { DEFAULT_AVATAR_SCOPE } from "../../../shared/types"

export const MIGRATED = `EXISTS (SELECT 1 FROM packages WHERE product_id = d.id AND migrated_to IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM packages WHERE product_id = d.id AND migrated_to IS NULL AND shared = 0)`

export const INDEXED_HASHES = `SELECT j.value->>'sha256' FROM index_releases, json_each(index_releases.files) j WHERE j.value->>'sha256' IS NOT NULL
  UNION SELECT j.value->>'sha256' FROM seller_versions, json_each(seller_versions.files) j WHERE j.value->>'sha256' IS NOT NULL`

export const UNSORTED = `f.ignored = 0 AND NOT EXISTS (SELECT 1 FROM release_files rf WHERE rf.hash = f.hash)
  AND f.hash NOT IN (${INDEXED_HASHES})`

export const LISTED = "d.deleted_at IS NULL AND d.hidden = 0"

export const LIVE_RELEASE = "r.state = 'finalized' AND r.deleted_at IS NULL"

export const PUBLISHED_RELEASE = `${LIVE_RELEASE} AND r.built_sha256 IS NOT NULL`

export const TAKES_AVATARS = `COALESCE((SELECT avatar_scope FROM categories WHERE id = d.category_id), '${DEFAULT_AVATAR_SCOPE}') <> 'self'`

export const PUBLISHED_PACKAGE = "d.published = 1 AND d.deleted_at IS NULL AND p.published = 1 AND p.shared = 0"

export const AVAILABLE_INDEX = "r.removed = 0 AND r.blocked IS NULL"

export const PUBLISHED_INDEX = "r.alcom = 1 AND r.blocked IS NULL AND d.published = 1 AND d.deleted_at IS NULL"

export const releaseLabel = (release: { label: string; version: string }): string => release.label || release.version

export const highest = <T extends { version: string }>(list: T[]): T | undefined =>
	list.reduce<T | undefined>((top, r) => (!top || compareVersions(r.version, top.version) > 0 ? r : top), undefined)

export const latestRelease = <T extends { version: string; state: string; deletedAt: string | null }>(
	releases: T[],
): T | undefined => highest(releases.filter((r) => r.state === "finalized" && !r.deletedAt))
