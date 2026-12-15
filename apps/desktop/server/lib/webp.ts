import { THUMBNAIL_SIZE } from "@avatance/shared"

export const IMAGE_LIMIT = 512 * 1024

function webpSize(data: Buffer): [number, number] | null {
	if (data.length < 30 || data.toString("latin1", 0, 4) !== "RIFF" || data.toString("latin1", 8, 12) !== "WEBP")
		return null
	switch (data.toString("latin1", 12, 16)) {
		case "VP8X":
			return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1]
		case "VP8 ":
			return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff]
		case "VP8L":
			return [(data.readUInt32LE(21) & 0x3fff) + 1, ((data.readUInt32LE(21) >>> 14) & 0x3fff) + 1]
		default:
			return null
	}
}

export const isThumbnail = (data: Buffer): boolean =>
	data.length <= IMAGE_LIMIT && !!webpSize(data)?.every((n) => n === THUMBNAIL_SIZE)
export const THUMBNAIL_FILE = "thumbnail.webp"
export const thumbnailUrl = (indexUrl: string): string => new URL(THUMBNAIL_FILE, indexUrl).href
