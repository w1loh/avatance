export const plainText = (text: string): string =>
	text.replace(/[\x00-\x09\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, "")
