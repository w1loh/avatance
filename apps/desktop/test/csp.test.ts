import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { contentPolicy } from "../server/utils/csp"

const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`

describe("画面の CSP", () => {
	it("埋め込みのスクリプトだけをハッシュで許可する", () => {
		const policy = contentPolicy(
			'<script>a()</script><script type="module" src="/x.js"></script><script>b()</script>',
		)
		const scripts = policy.split("; ").find((d) => d.startsWith("script-src"))!
		expect(scripts).toBe(`script-src 'self' ${hash("a()")} ${hash("b()")}`)
		expect(policy).not.toContain("unsafe-eval")
		expect(policy).toContain("frame-ancestors 'none'")
		expect(policy).toContain("object-src 'none'")
	})
})
