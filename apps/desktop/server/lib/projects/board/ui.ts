import { type BoardFontName, type BoardLayout, type BoardText, ROUND } from "../../../../shared/board"
import { FONT_ID } from "./font"
import { ref } from "./scene"
import { asset, color, color32, MATERIAL_ID, NONE, quote, script } from "./yaml"

export const UI = {
	scaler: script("0cd44c1031e13a943bb63640046fad76"),
	raycaster: script("dc42784cf147c0c48a680349fa168899"),
	image: script("fe87c0e1cc204ed48ad3b37840f39efc"),
	scroll: script("1aa08ab6e0800fa44ae55d278d1423e3"),
	bar: script("2a4db7a114972834c8e4117be1d82ba3"),
	mask: script("3312d7739989d2b4e91e6319e9a96d76"),
	text: script("f4688fdb7df04437aeb418b961361dc5"),
	shape: script("661092b4961be7145bfbe56e1e62337b", -1533785930),
}

export interface Look {
	hit?: boolean
	pad?: number
	sprite?: string
	radius?: number
}

export function graphic(tint: string, options: Look = {}) {
	const pad = -(options.pad ?? 0)
	return `  m_Material: ${NONE}
  m_Color: ${tint}
  m_RaycastTarget: ${options.hit ? 1 : 0}
  m_RaycastPadding: {x: ${pad}, y: 0, z: ${pad}, w: 0}
  m_Maskable: 1
  m_Sprite: ${options.sprite ? asset(options.sprite, 21300000, 3) : NONE}
  m_Type: ${options.radius ? 1 : 0}
  m_PreserveAspect: 0
  m_FillCenter: 1
  m_PixelsPerUnitMultiplier: ${options.radius ? ROUND.radius / options.radius : 1}
`
}

export const text = (one: BoardText, fonts: Record<BoardFontName, string>) => `  m_Material: ${NONE}
  m_Color: {r: 1, g: 1, b: 1, a: 1}
  m_RaycastTarget: 0
  m_RaycastPadding: {x: 0, y: 0, z: 0, w: 0}
  m_Maskable: 1
  m_text: ${quote(one.text)}
  m_isRightToLeft: 0
  m_fontAsset: ${asset(fonts[one.font], FONT_ID)}
  m_sharedMaterial: ${asset(fonts[one.font], MATERIAL_ID)}
  m_fontColor32:
    serializedVersion: 2
    rgba: ${color32(one.color)}
  m_fontColor: ${color(one.color)}
  m_fontSize: ${one.size}
  m_fontSizeBase: ${one.size}
  m_fontWeight: 400
  m_enableAutoSizing: 0
  m_fontStyle: 0
  m_HorizontalAlignment: ${one.align === "right" ? 4 : 1}
  m_VerticalAlignment: 256
  m_enableWordWrapping: 0
  m_TextWrappingMode: 0
  m_overflowMode: 0
  m_enableKerning: 0
  m_ActiveFontFeatures: 
  m_isRichText: 0
  m_parseCtrlCharacters: 0
  m_margin: {x: 0, y: 0, z: 0, w: 0}
`

export const renderer = (material: string) => `  m_Enabled: 1
  m_CastShadows: 1
  m_ReceiveShadows: 1
  m_LightProbeUsage: 1
  m_ReflectionProbeUsage: 1
  m_Materials:
  - ${asset(material, MATERIAL_ID)}
`

export const CANVAS = `  m_Enabled: 1
  serializedVersion: 3
  m_RenderMode: 2
  m_Camera: ${NONE}
  m_PlaneDistance: 100
  m_PixelPerfect: 0
  m_ReceivesEvents: 1
  m_OverrideSorting: 0
  m_OverridePixelPerfect: 0
  m_SortingBucketNormalizedSize: 0
  m_AdditionalShaderChannelsFlag: 25
  m_SortingLayerID: 0
  m_SortingOrder: 0
  m_TargetDisplay: 0
`

export const collider = ({ width, height }: Pick<BoardLayout, "width" | "height">) => `  m_Material: ${NONE}
  m_IsTrigger: 1
  m_Enabled: 1
  serializedVersion: 2
  m_Size: {x: ${width}, y: ${height}, z: 1}
  m_Center: {x: 0, y: 0, z: 0}
`

export const scrollbar = (handle: { image: number; transform: number }, size: number) => `  m_Navigation:
    m_Mode: 0
  m_Transition: 0
  m_Interactable: 1
  m_TargetGraphic: ${ref(handle.image)}
  m_HandleRect: ${ref(handle.transform)}
  m_Direction: 2
  m_Value: 1
  m_Size: ${Math.round(size * 1e4) / 1e4}
  m_NumberOfSteps: 0
`

export const scrollRect = (ids: { content: number; viewport: number; bar: number }) => `  m_Content: ${ref(ids.content)}
  m_Horizontal: 0
  m_Vertical: 1
  m_MovementType: 2
  m_Inertia: 1
  m_DecelerationRate: 0.135
  m_ScrollSensitivity: 40
  m_Viewport: ${ref(ids.viewport)}
  m_HorizontalScrollbar: ${NONE}
  m_VerticalScrollbar: ${ref(ids.bar)}
  m_VerticalScrollbarVisibility: 1
  m_VerticalScrollbarSpacing: 0
`
