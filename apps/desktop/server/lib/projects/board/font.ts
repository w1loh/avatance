import type { BoardFont } from "../../../../shared/types"
import { ASCENT, LINE } from "../../../../shared/types"
import { HEADER, material, NONE, OWNER, script } from "./yaml"

const FONT_ASSET = "71c1514a6bd24e1e882cebbe1904ce04"
const TMP_SHADER = "fe393ace9b354375a9cb14cdbbc28be4"
const SDFAA = 4165
export const FONT_ID = 11400000
export const FONT_MATERIAL_ID = 2100000

export function fontAsset(name: string, { size, padding, glyphs }: BoardFont, atlas: string, side: number): string {
	const texture = `{fileID: 2800000, guid: ${atlas}, type: 3}`
	const space = glyphs.find(([unicode]) => unicode === 32)?.[7] ?? size / 4
	const glyphTable = glyphs.map(
		([, x, y, width, height, bearingX, bearingY, advance], i) => `
  - m_Index: ${i + 1}
    m_Metrics:
      m_Width: ${width}
      m_Height: ${height}
      m_HorizontalBearingX: ${bearingX}
      m_HorizontalBearingY: ${bearingY}
      m_HorizontalAdvance: ${advance}
    m_GlyphRect:
      m_X: ${x}
      m_Y: ${y}
      m_Width: ${width}
      m_Height: ${height}
    m_Scale: 1
    m_AtlasIndex: 0`,
	)
	const characters = glyphs.map(
		([unicode], i) => `
  - m_ElementType: 1
    m_Unicode: ${unicode}
    m_GlyphIndex: ${i + 1}
    m_Scale: 1`,
	)
	return `${HEADER}${material({
		id: FONT_MATERIAL_ID,
		name: `${name} Material`,
		shader: script(TMP_SHADER, 4800000),
		texture: atlas,
		floats: {
			_ColorMask: 15,
			_GradientScale: padding + 1,
			_PerspectiveFilter: 0.875,
			_ScaleRatioA: padding / (padding + 1),
			_ScaleRatioB: 1,
			_ScaleRatioC: 0.73125,
			_ScaleX: 1,
			_ScaleY: 1,
			_StencilComp: 8,
			_StencilReadMask: 255,
			_StencilWriteMask: 255,
			_TextureHeight: side,
			_TextureWidth: side,
			_WeightBold: 0.75,
			_WeightNormal: 0,
		},
		colors: {
			_ClipRect: "{r: -32767, g: -32767, b: 32767, a: 32767}",
			_FaceColor: "{r: 1, g: 1, b: 1, a: 1}",
			_OutlineColor: "{r: 0, g: 0, b: 0, a: 1}",
			_UnderlayColor: "{r: 0, g: 0, b: 0, a: 0.5}",
		},
	})}--- !u!114 &${FONT_ID}
MonoBehaviour:
${OWNER}  m_GameObject: ${NONE}
  m_Enabled: 1
  m_EditorHideFlags: 0
  m_Script: ${script(FONT_ASSET)}
  m_Name: ${name}
  m_EditorClassIdentifier: 
  material: {fileID: ${FONT_MATERIAL_ID}}
  m_Version: 1.1.0
  m_AtlasPopulationMode: 0
  m_FaceInfo:
    m_FamilyName: Poppins, M PLUS 2
    m_StyleName: ${name}
    m_PointSize: ${size}
    m_Scale: 1
    m_LineHeight: ${size * LINE}
    m_AscentLine: ${size * ASCENT}
    m_CapLine: ${size * 0.7}
    m_MeanLine: ${size * 0.55}
    m_Baseline: 0
    m_DescentLine: ${size * (ASCENT - 1)}
    m_SuperscriptOffset: ${size * ASCENT}
    m_SuperscriptSize: 0.5
    m_SubscriptOffset: ${size * (ASCENT - 1)}
    m_SubscriptSize: 0.5
    m_UnderlineOffset: ${size * -0.1}
    m_UnderlineThickness: ${size * 0.05}
    m_StrikethroughOffset: ${size * 0.25}
    m_StrikethroughThickness: ${size * 0.05}
    m_TabWidth: ${space}
  m_GlyphTable:${glyphTable.join("") || " []"}
  m_CharacterTable:${characters.join("") || " []"}
  m_AtlasTextures:
  - ${texture}
  m_AtlasTextureIndex: 0
  m_IsMultiAtlasTexturesEnabled: 0
  m_ClearDynamicDataOnBuild: 0
  m_AtlasWidth: ${side}
  m_AtlasHeight: ${side}
  m_AtlasPadding: ${padding}
  m_AtlasRenderMode: ${SDFAA}
  m_FallbackFontAssetTable: []
  atlas: ${NONE}
  normalStyle: 0
  normalSpacingOffset: 0
  boldStyle: 0.75
  boldSpacing: 7
  italicStyle: 35
  tabSize: 10
`
}
