import { existsSync } from "node:fs"
import { CARD_LIMIT } from "@avatance/shared"
import { z } from "zod"
import type { Revisions, SellerData } from "../../shared/types"
import { UserError } from "../lib/errors"
import { Id } from "../lib/ids"
import { PDF_LIMIT, readVn3 } from "../lib/license"
import { DraftVersion, ItemInput, KeyName, Passphrase, ProfileInput, VariantInput } from "../lib/seller/inputs"
import { restore } from "../lib/seller/restore"
import type { Route } from "../utils/route"

export default (route: Route) => {
	route("get", "/seller", (): SellerData & { revisions: Revisions } => {
		const { lib, seller } = useApp()
		seller.drafts.checkAll().catch(logError)
		return { ...seller.overview(), revisions: lib.revisions() }
	})
	route("post", "/seller", async (event) => useApp().seller.profile.save(ProfileInput.parse(await readJson(event))))
	route("post", "/seller/page", async (event) =>
		useApp().seller.profile.setPage(z.object({ enabled: z.boolean() }).parse(await readJson(event)).enabled),
	)
	route("post", "/seller/output", () => {
		const folder = useApp().seller.profile.get()?.output
		if (!folder || !existsSync(folder)) throw new UserError("出力先フォルダが見つかりません。", 404)
		openExternal(folder)
	})

	const KeyForm = z.object({ name: KeyName })
	route("post", "/seller/keys", async (event) => ({
		id: await useApp().seller.keys.add(KeyForm.parse(await readJson(event)).name),
	}))
	route("post", "/seller/keys/import", async (event) => {
		const { text, passphrase } = z
			.object({ text: z.string().max(CARD_LIMIT), passphrase: z.string().max(500) })
			.parse(await readJson(event))
		return { id: await useApp().seller.keys.import(text, passphrase) }
	})
	route("patch", "/seller/keys/:id", async (event) =>
		useApp().seller.keys.rename(param(event), KeyForm.parse(await readJson(event)).name),
	)
	route("delete", "/seller/keys/:id", (event) => useApp().seller.keys.remove(param(event)))
	route("post", "/seller/keys/:id/shop", (event) => useApp().seller.keys.useForShop(param(event)))
	route("post", "/seller/keys/:id/backup", async (event) =>
		useApp().seller.keys.backup(
			param(event),
			z.object({ passphrase: Passphrase }).parse(await readJson(event)).passphrase,
		),
	)
	route("post", "/seller/keys/:id/replace", async (event) => ({
		id: await useApp().seller.keys.replace(param(event), KeyForm.parse(await readJson(event)).name),
	}))

	route("get", "/seller/images/:hash", (event) => {
		const image = useApp().seller.images.get(param(event, "hash"))
		if (!image) throw new UserError("画像が見つかりません。", 404)
		cacheForever(event, "image/webp")
		return image
	})
	route("post", "/seller/items", async (event) => ({
		id: useApp().seller.catalog.addItem(ItemInput.parse(await readJson(event))),
	}))
	route("patch", "/seller/items/:id", async (event) =>
		useApp().seller.catalog.patchItem(param(event), ItemInput.parse(await readJson(event))),
	)
	route("delete", "/seller/items/:id", (event) => useApp().seller.catalog.removeItem(param(event)))
	route("post", "/seller/versions/:id/license", async (event) => {
		const license = readVn3(await readBytes(event, PDF_LIMIT))
		if (!license)
			throw new UserError(
				"VN3 ライセンスの PDF として読み取れませんでした。ジェネレータで作成した日本語の PDF を選択してください。",
			)
		useApp().seller.drafts.setLicense(param(event), license)
	})
	route("post", "/seller/items/:id/variants", async (event) => ({
		id: useApp().seller.catalog.addVariant(param(event), VariantInput.parse(await readJson(event))),
	}))
	route("patch", "/seller/variants/:id", async (event) =>
		useApp().seller.catalog.patchVariant(param(event), VariantInput.parse(await readJson(event))),
	)
	route("delete", "/seller/variants/:id", (event) => useApp().seller.catalog.removeVariant(param(event)))
	route("post", "/seller/variants/:id/card", (event) => useApp().seller.publisher.card(param(event)))
	route("post", "/seller/variants/:id/verify", (event) => useApp().seller.verifier.verify(param(event)))
	route("post", "/seller/variants/:id/versions", async (event) => {
		const { seller } = useApp()
		const id = seller.drafts.save(param(event), DraftVersion.parse(await readJson(event)))
		seller.drafts.checkAll().catch(logError)
		return { id }
	})
	route("post", "/seller/versions/:id/withdraw", async (event) =>
		useApp().seller.drafts.withdraw(
			param(event),
			z.object({ withdrawn: z.boolean() }).parse(await readJson(event)).withdrawn,
		),
	)
	route("delete", "/seller/versions/:id", (event) => useApp().seller.drafts.remove(param(event)))
	route("delete", "/seller/versions/:id/license", (event) => useApp().seller.drafts.setLicense(param(event), null))

	route("post", "/seller/export", async (event) =>
		useApp().seller.publisher.export(
			z.object({ ids: z.array(Id).max(5000).optional() }).parse(await readJson(event)).ids,
		),
	)
	route("post", "/seller/restore", () => restore(useApp().seller))
	route("post", "/seller/archive", async (event) => {
		const { moved } = z.object({ moved: z.boolean().default(false) }).parse(await readJson(event))
		const data = await useApp().seller.publisher.archive(moved)
		attachment(event, "application/zip", moved ? "avatance-moved.zip" : "avatance-index.zip")
		return data
	})

	route("post", "/seller/hosting/connect", (event) => {
		openUrl(useApp().seller.hosting.begin(event.node.req.socket.localPort ?? 0))
	})
	route("get", "/seller/hosting/accounts", () => useApp().seller.hosting.accounts())
	route("post", "/seller/hosting", async (event) => ({
		url: await useApp().seller.hosting.configure(
			z
				.object({
					accountId: z.string().regex(/^[0-9a-f]{32}$/),
					subdomain: z.string().trim().toLowerCase().max(63).optional(),
					worker: z.string().trim().toLowerCase().max(63),
					replaceUrl: z.boolean().optional(),
				})
				.parse(await readJson(event)),
		),
	}))
	route("post", "/seller/hosting/deploy", () => useApp().seller.hosting.deployAll())
	route("delete", "/seller/hosting", () => useApp().seller.hosting.disconnect())
}
