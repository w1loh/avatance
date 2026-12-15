export const LOCAL_PREFIX = "local.avatance."
export const isLocalName = (vpmName: string): boolean => vpmName.startsWith(LOCAL_PREFIX)
export const alcomName = (shop: string, name: string): string =>
	shop && !name.startsWith(`${shop} | `) ? `${shop} | ${name}` : name
