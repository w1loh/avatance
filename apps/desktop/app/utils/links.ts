const LINK = /(https?:\/\/[^\s<>"'`()[\]]*[^\s<>"'`()[\].,:;])/

export const splitLinks = (text: string) => text.split(LINK).map((part, i) => ({ text: part, isLink: i % 2 === 1 }))
export const secured = (url: string) => url.replace(/^http:/, "https:")
