import { LABEL_ICONS } from "./shared/types"

export default defineNuxtConfig({
	compatibilityDate: "2026-12-01",
	ssr: false,
	devtools: { enabled: false },
	telemetry: false,
	sourcemap: false,
	modules: ["@nuxt/ui", "@nuxt/fonts"],
	fonts: {
		provider: "npm",
		priority: ["npm"],
		providers: {
			google: false,
			googleicons: false,
			bunny: false,
			fontshare: false,
			fontsource: false,
			adobe: false,
		},
		families: [
			{ name: "Poppins", provider: "npm", weights: [400, 500, 600, 700], styles: ["normal"] },
			{
				name: "M PLUS 2 Variable",
				provider: "npm",
				weights: ["100 900"],
				styles: ["normal"],
				subsets: ["japanese", "latin", "latin-ext"],
				global: true,
			},
		],
	},
	css: ["~/assets/main.css"],
	ui: {
		fonts: false,
		colorMode: false,
		theme: { colors: ["primary", "error"], transitions: false, defaultVariants: { color: "neutral", size: "sm" } },
		experimental: { componentDetection: true },
	},
	icon: {
		provider: "none",
		clientBundle: {
			scan: { globInclude: ["app/**/*.{vue,ts}"], globExclude: [] },
			icons: Object.keys(LABEL_ICONS).map((name) => `lucide:${name}`),
		},
	},
	app: {
		head: {
			title: "Avatance",
			htmlAttrs: { lang: "ja" },
			meta: [
				{ name: "referrer", content: "no-referrer" },
				{ name: "color-scheme", content: "light dark" },
			],
			script: [
				{
					innerHTML:
						'document.documentElement.classList.add(localStorage.getItem("theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"))',
					tagPosition: "head",
				},
			],
			link: [{ rel: "icon", type: "image/svg+xml", href: "/icon.svg" }],
		},
	},
	nitro: { preset: "node-server", sourceMap: false, serveStatic: "inline" },
	routeRules: { "/**": { headers: { "cache-control": "no-cache" } } },
	build: { transpile: ["@avatance/shared"] },
	typescript: { strict: true },
})
