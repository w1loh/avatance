import { THUMBNAIL_SIZE } from "@avatance/shared"

export async function toThumbnail(file: Blob): Promise<string> {
	const image = await createImageBitmap(file).catch(() => {
		throw new ApiError("画像の読み取りに失敗しました。PNG、JPEG、WebP の画像を選択してください。")
	})
	const canvas = new OffscreenCanvas(THUMBNAIL_SIZE, THUMBNAIL_SIZE)
	const context = canvas.getContext("2d")!
	const side = Math.min(image.width, image.height)
	context.imageSmoothingQuality = "high"
	context.drawImage(
		image,
		(image.width - side) / 2,
		(image.height - side) / 2,
		side,
		side,
		0,
		0,
		THUMBNAIL_SIZE,
		THUMBNAIL_SIZE,
	)
	image.close()
	return readImage(await canvas.convertToBlob({ type: "image/webp", quality: 0.85 }))
}

export const readImage = (file: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader()
		reader.onload = () => resolve(reader.result as string)
		reader.onerror = () => reject(reader.error)
		reader.readAsDataURL(file)
	})
