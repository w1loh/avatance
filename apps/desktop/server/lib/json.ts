export const parseJson = (text: string): any => JSON.parse(text.replace(/^\uFEFF/, ""))
