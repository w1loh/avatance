import { createReadStream } from "node:fs"
import { Deps, isSemver, PACKAGE_NAME, plainText } from "@avatance/shared"
import { z } from "zod"
import type { Inspection, UnityPackageInfo } from "../../shared/types"
import { ZipReader } from "./archive"
import { parseJson } from "./json"
import { filePdfs, findLicense, packagePdfs, PDF_LIMIT, zipPdfs } from "./license"
import { importBudget, scanPackage, SCRIPT } from "./unitypackage"

const RESERVED = /^com\.(vrchat|unity)\./
export const UNITY_VERSION = "2022.3"
export const isReserved = (name: string): boolean => RESERVED.test(name)
const optional = <T extends z.ZodType>(type: T) => type.optional().catch(undefined)
const text = (max: number) => z.string().max(max).transform(plainText)
const Link = optional(
	z
		.string()
		.max(2000)
		.regex(/^https:\/\//),
)
const Legacy = optional(
	z.record(z.string(), z.unknown()).transform(
		(paths) =>
			Object.fromEntries(
				Object.entries(paths)
					.filter(
						([path, guid]) =>
							typeof guid === "string" &&
							guid.length <= 64 &&
							/^assets[\\/]+[^\\/]/i.test(path) &&
							!/(^|[\\/])\.{1,2}([\\/]|$)/.test(path),
					)
					.slice(0, 1000),
			) as Record<string, string>,
	),
)
export const VpmManifest = z.object({
	name: z.string().max(214).regex(PACKAGE_NAME),
	version: z.string().max(100).refine(isSemver),
	displayName: text(300).optional(),
	description: text(5000).optional(),
	unity: optional(z.string().max(20)),
	author: optional(
		z.union([
			text(200).transform((name) => ({ name })),
			z.object({ name: text(200), email: optional(text(200)), url: Link }),
		]),
	),
	vpmDependencies: Deps.optional(),
	keywords: optional(z.array(text(100)).max(50)),
	license: optional(text(200)),
	documentationUrl: Link,
	changelogUrl: Link,
	licensesUrl: Link,
	legacyFolders: Legacy,
	legacyFiles: Legacy,
	legacyPackages: optional(
		z
			.array(z.string().max(214))
			.max(100)
			.transform((names) => names.filter((name) => !isReserved(name))),
	),
	"vrc-get": optional(z.object({ yanked: optional(z.union([z.boolean(), text(500)])) })),
})
export type VpmManifest = z.infer<typeof VpmManifest>

const DOC = /\.(txt|md|pdf|html?)$/i

const describe = (path: string, pathnames: string[]): UnityPackageInfo => ({
	path,
	assets: pathnames.length,
	hasScripts: pathnames.some((name) => SCRIPT.test(name)),
})

export async function inspectFile(path: string, name: string, hash: string): Promise<Inspection> {
	const result: Inspection = {
		type: "other",
		unityPackages: [],
		vpm: null,
		docs: [],
		license: null,
		suggestedKind: "archive",
		error: null,
	}
	const budget = importBudget()
	try {
		if (/\.unitypackage$/i.test(name)) {
			result.type = "unitypackage"
			const { pathnames, pdfs } = await scanPackage(createReadStream(path), budget, PDF_LIMIT)
			result.unityPackages = [describe("", pathnames)]
			result.license = await findLicense(packagePdfs(pdfs, hash, ""))
		} else if (/\.zip$/i.test(name)) {
			result.type = "zip"
			await ZipReader.use(path, async (zip) => {
				const pdfs = zipPdfs(zip, hash)
				for (const entry of zip.contents) {
					if (/\.unitypackage$/i.test(entry.path)) {
						const scan = await scanPackage(await zip.stream(entry), budget, PDF_LIMIT)
						result.unityPackages.push(describe(entry.path, scan.pathnames))
						pdfs.push(...packagePdfs(scan.pdfs, hash, entry.path))
					} else if (entry.path === "package.json") {
						const text = (await zip.read(entry, 1024 * 1024)).toString("utf8")
						try {
							result.vpm = VpmManifest.parse(parseJson(text))
						} catch {}
					} else if (DOC.test(entry.path) && result.docs.length < 50) {
						result.docs.push(entry.path)
					}
				}
				result.license = await findLicense(pdfs)
			})
		} else if (/\.pdf$/i.test(name)) {
			result.license = await findLicense(await filePdfs(path, name, hash))
		}
	} catch (error) {
		result.error =
			error instanceof Error && error.name === "UserError" ? error.message : "内容の読み取りに失敗しました。"
	}
	if (!result.error && (result.vpm || result.unityPackages.length)) result.suggestedKind = "unity"
	return result
}
