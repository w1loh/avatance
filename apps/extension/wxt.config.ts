import { EXTENSION_KEY } from "@avatance/shared"
import { defineConfig } from "wxt"

export default defineConfig({
	modules: ["@wxt-dev/module-vue"],
	manifest: {
		name: "Avatance Connector",
		description:
			"BOOTH でダウンロードしたファイルを Avatance に登録し、保存済みの商品を表示します（BOOTH 非公式）。",
		key: EXTENSION_KEY,
		minimum_chrome_version: "120",
		permissions: ["alarms", "downloads", "storage"],
		host_permissions: [
			"https://booth.pm/*",
			"https://*.booth.pm/*",
			"https://booth.pximg.net/*",
			"http://127.0.0.1/*",
		],
		action: { default_title: "Avatance Connector" },
	},
	vite: () => ({ build: { sourcemap: false } }),
	webExt: { disabled: true },
})
