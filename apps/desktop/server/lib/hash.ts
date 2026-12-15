import { createHash, timingSafeEqual } from "node:crypto"

const digest = (value: string | Uint8Array) => createHash("sha256").update(value)

export const sha256 = (value: string | Uint8Array): string => digest(value).digest("hex")
export const digestOf = (value: unknown): string => sha256(JSON.stringify(value))
export const safeEqual = (a: string, b: string): boolean => timingSafeEqual(digest(a).digest(), digest(b).digest())
