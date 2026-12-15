import { satisfies } from "@avatance/shared"
import { expect, it } from "vitest"

it.each([
	["1.2.3", ">=1.2.0", true],
	["1.1.9", ">=1.2.0", false],
	["1.9.0", "^1.2.0", true],
	["2.0.0", "^1.2.0", false],
	["2.0.0-beta.1", "^1.2.0", false],
	["0.2.9", "^0.2.3", true],
	["0.3.0", "^0.2.3", false],
	["1.2.9", "~1.2.0", true],
	["1.3.0", "~1.2.0", false],
	["1.5.0", "1.x", true],
	["2.0.0", "1.x", false],
	["1.2.3", "1.2.3", true],
	["1.2.4", "1.2.3", false],
	["9.9.9", "", true],
	["1.5.0", ">=1.0.0 <2.0.0", true],
	["2.0.0", ">=1.0.0 <2.0.0", false],
	["3.1.0", "1.0.0 || >=3.0.0", true],
	["1.0.0", ">= 1.0.0", true],
	["1.0.0", "不正", false],
])("%s は %s を満たす: %s", (version, range, expected) => {
	expect(satisfies(version, range)).toBe(expected)
})
