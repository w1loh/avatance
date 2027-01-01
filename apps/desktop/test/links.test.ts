import { expect, it } from "vitest"
import { secured, splitLinks } from "../app/utils/links"

it("文章の中の URL だけを取り出し、前後の記号は含めない", () => {
	const text = "See [a](https://a.example/x_(y)), http://b.example/1.0/.\nhttps://c.example: end"
	const parts = splitLinks(text)
	expect(parts.map((part) => part.text).join("")).toBe(text)
	expect(parts.flatMap((part) => (part.isLink ? [part.text] : []))).toEqual([
		"https://a.example/x_",
		"http://b.example/1.0/",
		"https://c.example",
	])
	expect(splitLinks("no links")).toEqual([{ text: "no links", isLink: false }])
	expect(secured("http://b.example/1.0/")).toBe("https://b.example/1.0/")
})
