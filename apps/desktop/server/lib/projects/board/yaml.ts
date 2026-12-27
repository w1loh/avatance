import type { BoardLayout } from "../../../../shared/types"

export const HEADER = "%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n"
export const NONE = "{fileID: 0}"
export const OWNER = `  m_ObjectHideFlags: 0
  m_CorrespondingSourceObject: ${NONE}
  m_PrefabInstance: ${NONE}
  m_PrefabAsset: ${NONE}
`

export const script = (guid: string, id: number = 11500000) => `{fileID: ${id}, guid: ${guid}, type: 3}`
export const asset = (guid: string, id: number, type = 2) => `{fileID: ${id}, guid: ${guid}, type: ${type}}`

export const quote = (text: string) =>
	JSON.stringify(text).replace(/[^\x20-\x7e]/gu, (char) => {
		const code = char.codePointAt(0)!
		return code > 0xffff
			? `\\U${code.toString(16).toUpperCase().padStart(8, "0")}`
			: `\\u${code.toString(16).toUpperCase().padStart(4, "0")}`
	})

const channels = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

export function color(hex: string, alpha = 1): string {
	const [r, g, b] = channels(hex).map((v) => Math.round((v / 255) * 1e6) / 1e6)
	return `{r: ${r}, g: ${g}, b: ${b}, a: ${alpha}}`
}

export function color32(hex: string): number {
	const [r, g, b] = channels(hex) as [number, number, number]
	return 0xff000000 + b * 0x10000 + g * 0x100 + r
}

export const material = ({
	id = 2100000,
	name,
	shader,
	texture,
	floats,
	colors,
}: {
	id?: number
	name: string
	shader: string
	texture?: string
	floats: Record<string, number>
	colors: Record<string, string>
}) => {
	const rows = (values: Record<string, string | number>) =>
		Object.entries(values)
			.map(([key, value]) => `\n    - ${key}: ${value}`)
			.join("")
	return `--- !u!21 &${id}
Material:
  serializedVersion: 6
${OWNER}  m_Name: ${name}
  m_Shader: ${shader}
  m_ShaderKeywords:
  m_LightmapFlags: 4
  m_EnableInstancingVariants: 0
  m_DoubleSidedGI: 0
  m_CustomRenderQueue: -1
  stringTagMap: {}
  disabledShaderPasses: []
  m_SavedProperties:
    serializedVersion: 3
    m_TexEnvs:
    - _MainTex:
        m_Texture: ${texture ? asset(texture, 2800000, 3) : NONE}
        m_Scale: {x: 1, y: 1}
        m_Offset: {x: 0, y: 0}
    m_Floats:${rows(floats)}
    m_Colors:${rows(colors)}
`
}

const STANDARD = "{fileID: 46, guid: 0000000000000000f000000000000000, type: 0}"

export const bodyMaterial = ({ body }: Pick<BoardLayout, "body">) =>
	HEADER +
	material({
		name: "Board",
		shader: STANDARD,
		floats: { _Glossiness: 0.35, _Metallic: 0 },
		colors: { _Color: color(body) },
	})

export const assetMeta = (guid: string, main: number) => `fileFormatVersion: 2
guid: ${guid}
NativeFormatImporter:
  externalObjects: {}
  mainObjectFileID: ${main}
  userData: 
  assetBundleName: 
  assetBundleVariant: 
`
