import { z } from "zod"

if ("document" in globalThis || !("process" in globalThis)) z.config({ jitless: true })
