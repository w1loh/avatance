import { randomBytes } from "node:crypto"
import { z } from "zod"

export const Id = z.string().regex(/^[0-9a-f]{16}$/)
export const newId = (): string => randomBytes(8).toString("hex")
