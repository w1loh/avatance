import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { defineNuxtModule } from "nuxt/kit"
import type { LicenseList } from "../shared/types"

type Component = LicenseList["components"][number]

const MIT = (owner: string) => `MIT License

Copyright (c) ${owner}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"))
const clean = (url: string) =>
	url
		.replace(/^git\+/, "")
		.replace(/^git:\/\//, "https://")
		.replace(/\.git$/, "")
		.replace(/^github:/, "https://github.com/")
		.replace(/^([\w-]+\/[\w.-]+)$/, "https://github.com/$1")

function licenseText(dir: string): string {
	return readdirSync(dir, { withFileTypes: true })
		.filter((f) => f.isFile() && /^(licen[sc]e|copying|notice)/i.test(f.name))
		.map((f) => readFileSync(join(dir, f.name), "utf8").replaceAll("\r\n", "\n").trim())
		.join("\n\n----\n\n")
}

export default defineNuxtModule({
	meta: { name: "licenses" },
	setup(_, nuxt) {
		if (nuxt.options.dev) return
		const root = nuxt.options.rootDir
		const dirs = new Set<string>()
		const collect = {
			name: "collect-licenses",
			generateBundle(_options: unknown, bundle: Record<string, any>) {
				for (const id of Object.values(bundle).flatMap((chunk) => chunk.moduleIds ?? [])) {
					const match = String(id)
						.replaceAll("\\", "/")
						.replace(/^\0/, "")
						.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/?]+)\//)
					if (match && existsSync(join(match[1]!, "package.json"))) dirs.add(realpathSync(match[1]!))
				}
			},
		}
		nuxt.hook("vite:extendConfig", (config) => {
			;(config.plugins as unknown[]).push(collect)
			const worker = config.worker?.plugins
			Object.assign(config, { worker: { ...config.worker, plugins: () => [...(worker?.() ?? []), collect] } })
		})
		nuxt.hook("nitro:init", (nitro) => {
			nitro.hooks.hook("rollup:before", (_nitro, config) => {
				;(config.plugins as unknown[]).push(collect)
			})
			nitro.hooks.hook("compiled", () => {
				const wxt = realpathSync(join(root, "../extension/node_modules/wxt"))
				for (const dir of ["tailwindcss", "@iconify-json/lucide", "@nuxt/ui"].map((name) =>
					join(root, "node_modules", name),
				))
					dirs.add(realpathSync(dir))
				for (const dir of [wxt, join(wxt, "../@wxt-dev/browser")]) dirs.add(realpathSync(dir))
				const traced = join(nitro.options.output.serverDir, "node_modules")
				const walk = (dir: string) => {
					for (const entry of existsSync(dir) ? readdirSync(dir) : []) {
						if (entry.startsWith("@")) walk(join(dir, entry))
						else if (existsSync(join(dir, entry, "package.json"))) dirs.add(realpathSync(join(dir, entry)))
					}
				}
				walk(traced)

				const texts: string[] = []
				const components = new Map<string, Component>()
				const add = (component: Omit<Component, "text">, text: string) => {
					const key = `${component.name}@${component.version}`
					const known = components.get(key)
					if (known && known.text >= 0) return
					if (text && !texts.includes(text)) texts.push(text)
					components.set(key, { ...component, text: texts.indexOf(text) })
				}
				const own = (name: string) =>
					readFileSync(join(root, "licenses", `${name}.txt`), "utf8")
						.replaceAll("\r\n", "\n")
						.trim()
				add(
					{
						name: "Bun",
						version: process.env.AVATANCE_BUN_VERSION ?? process.versions.bun ?? "",
						license: "MIT ほか、JavaScriptCore は LGPL-2",
						url: "https://bun.com",
					},
					own("bun"),
				)
				for (const [name, url] of [
					["Universal Animation Library", "https://quaternius.com/packs/universalanimationlibrary.html"],
					["Universal Animation Library 2", "https://quaternius.com/packs/universalanimationlibrary2.html"],
				] as const)
					add({ name, version: "Standard", license: "CC0-1.0", url }, own("universal-animation-library"))
				add(
					{
						name: "KayKit Character Animations",
						version: "1.1",
						license: "CC0-1.0",
						url: "https://kaylousberg.itch.io/kaykit-character-animations",
					},
					own("kaykit"),
				)
				add(
					{
						name: "茜犬-Akane-",
						version: "1.0",
						license: "CC0-1.0",
						url: "https://booth.pm/ja/items/8861598",
					},
					own("akane"),
				)

				for (const dir of dirs) {
					const pkg = readJson(join(dir, "package.json"))
					if (!pkg.name || !pkg.version || pkg.name.startsWith("@avatance/")) continue
					const author =
						(typeof pkg.author === "string" ? pkg.author : (pkg.author?.name ?? "")).replace(
							/\s*[<(].*$/,
							"",
						) || `${pkg.name} contributors`
					const license =
						typeof pkg.license === "string"
							? pkg.license
							: (pkg.license?.type ?? pkg.licenses?.[0]?.type ?? "")
					const url = clean(
						typeof pkg.repository === "string"
							? pkg.repository
							: (pkg.repository?.url ?? pkg.homepage ?? ""),
					)
					add(
						{ name: pkg.name, version: pkg.version, license, url },
						licenseText(dir) ||
							(license === "MIT"
								? MIT(author)
								: license === "Apache-2.0"
									? own("apache-2.0")
									: pkg.name === "@iconify-json/lucide"
										? own("lucide")
										: ""),
					)
				}
				for (const crate of crates(root)) add(...crate(own))

				const list: LicenseList = {
					components: [...components.values()].sort((a, b) => a.name.localeCompare(b.name, "en")),
					texts,
				}
				const missing = list.components.filter((c) => c.text < 0 || !c.license)
				if (missing.length)
					throw new Error(
						`ライセンスを確認できません: ${missing.map((c) => `${c.name} ${c.version}`).join("、")}`,
					)
				writeFileSync(join(nitro.options.output.dir, "licenses.json"), JSON.stringify(list))
				console.log(`ライセンス ${list.components.length}件`)
			})
		})
	},
})

function crates(root: string): ((own: (name: string) => string) => [Omit<Component, "text">, string])[] {
	const cargo = join(process.env.CARGO_HOME ?? join(homedir(), ".cargo"), "bin", "cargo.exe")
	if (!existsSync(cargo)) return []
	const manifest = ["--manifest-path", join(root, "src-tauri", "Cargo.toml"), "--locked"]
	const run = (args: string[]) =>
		execFileSync(cargo, args, {
			encoding: "utf8",
			maxBuffer: 256 * 1024 * 1024,
			stdio: ["ignore", "pipe", "ignore"],
		})
	const used = new Set(
		run([
			"tree",
			...manifest,
			"-e",
			"normal",
			"--target",
			"x86_64-pc-windows-msvc",
			"--prefix",
			"none",
			"-f",
			"{p}",
		])
			.split("\n")
			.map((line) => line.split(" ").slice(0, 2).join(" ")),
	)
	const all = JSON.parse(
		run(["metadata", ...manifest, "--format-version", "1", "--filter-platform", "x86_64-pc-windows-msvc"]),
	).packages as {
		name: string
		version: string
		license: string | null
		repository: string | null
		authors: string[]
		manifest_path: string
	}[]
	const found = all.filter((p) => p.name !== "avatance" && used.has(`${p.name} v${p.version}`))
	const textOf = (name: string) => licenseText(join(found.find((p) => p.name === name)!.manifest_path, ".."))
	return [
		...found.map((p) => (own: (name: string) => string): [Omit<Component, "text">, string] => [
			{
				name: p.name,
				version: p.version,
				license: p.license ?? "",
				url: p.repository ?? `https://crates.io/crates/${p.name}`,
			},
			licenseText(join(p.manifest_path, "..")) ||
				(p.name.startsWith("webview2-com")
					? own("webview2-rs")
					: p.name === "selectors"
						? textOf("cssparser")
						: p.name === "alloc-stdlib"
							? textOf("alloc-no-stdlib")
							: ""),
		]),
		(own) => [
			{
				name: "Microsoft Edge WebView2 SDK",
				version: "",
				license: "BSD-3-Clause",
				url: "https://www.nuget.org/packages/Microsoft.Web.WebView2",
			},
			own("webview2"),
		],
	]
}
