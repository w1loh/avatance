import type sizes from "./shots.json"

export interface ShotItem {
	name: string
	text: string
	shot: keyof typeof sizes
	alt: string
}

export const adds: ShotItem[] = [
	{
		name: "ダウンロードの検知",
		text: "BOOTH でのダウンロードを拡張が検知し、商品名とショップ名を付けて取込",
		shot: "add-extension",
		alt: "拡張が取り込んだファイルが商品名とショップ名の付いた候補とともに並ぶ未整理の一覧",
	},
	{
		name: "ファイルをドロップ",
		text: "ZIP、unitypackage、フォルダを画面にドロップ",
		shot: "add-drop",
		alt: "ファイルをドラッグし、「ここにドロップして追加」と表示した画面",
	},
	{
		name: ".avatance",
		text: "対応する商品は新しいバージョンを自動で確認して取得",
		shot: "offer",
		alt: ".avatance をドロップし、配布インデックスの登録を確認する画面",
	},
	{
		name: "一括登録",
		text: "フォルダのドロップで商品名とバージョンを推定",
		shot: "batch-full",
		alt: "3件のファイルの商品とバージョンを確認する、一括登録の画面",
	},
	{
		name: "リリースの作成",
		text: "商品、バージョン、対応アバターを確認して登録",
		shot: "release",
		alt: "未整理のファイルから商品とバージョンを確認して登録する画面",
	},
]
export const packages: ShotItem[] = [
	{ name: "対応アバター", text: "着用可能なアバター", shot: "by-avatar", alt: "対応アバターで絞り込んだ商品の一覧" },
	{
		name: "種類（ジャンル）",
		text: "衣装、髪型、小道具など",
		shot: "by-category",
		alt: "種類（ジャンル）で絞り込んだ商品の一覧",
	},
	{ name: "タグ", text: "自由に設定した語句", shot: "by-tag", alt: "タグで絞り込んだ商品の一覧" },
	{
		name: "利用規約",
		text: "VN3 ライセンスの改変や配信の可否",
		shot: "filter-license",
		alt: "利用規約の条件を選ぶメニューを開いた商品の一覧",
	},
	{
		name: "プロジェクト",
		text: "使っているプロジェクト、未使用の商品",
		shot: "filter-project",
		alt: "プロジェクトの条件を選ぶメニューを開いた商品の一覧",
	},
	{ name: "状態", text: "Packages 導入の状況など", shot: "by-state", alt: "状態で絞り込んだ商品の一覧" },
	{
		name: "一括操作",
		text: "選択した商品の対応アバター、タグ、フォルダ、セットを変更",
		shot: "bulk-avatar",
		alt: "4件の商品を選択し、対応アバターの入力欄を開いた画面",
	},
	{
		name: "リスト表示",
		text: "画像とリストを切り替え、列の幅をドラッグで調整",
		shot: "list",
		alt: "商品をリストで表示し、対応アバター、バージョン、追加日を比較する画面",
	},
]
export const projects: ShotItem[] = [
	{
		name: "プロジェクトの一覧",
		text: "お気に入り、メモ、使っているアバター、更新の件数",
		shot: "projects-columns",
		alt: "お気に入りとメモ、アバター、更新の件数を表示したプロジェクトの一覧",
	},
	{
		name: "並べ替え",
		text: "名前、更新が多い順、照合の新しい順と古い順",
		shot: "projects-sort",
		alt: "プロジェクトの一覧の並べ替えのメニューを開いた画面",
	},
	{
		name: "更新が必要",
		text: "新しいバージョンがある商品をプロジェクトを横断して表示",
		shot: "project-updates",
		alt: "プロジェクトと商品、更新前後のバージョンを並べた「更新が必要」の一覧",
	},
	{
		name: "セットとして保存",
		text: "導入済みの商品とバージョンをそのまま保存",
		shot: "project-more",
		alt: "プロジェクトの画面の「…」を開き、「セットとして保存」を表示した画面",
	},
]
export const manages: ShotItem[] = [
	{
		name: "照合の結果",
		text: "導入済みのバージョン、変更、不足、手持ちの新しいバージョン",
		shot: "project",
		alt: "プロジェクトに導入済みの商品、バージョン、状態の一覧",
	},
	{
		name: "商品ごとの操作",
		text: "更新、再導入、ファイルの一覧、導入方法の変更",
		shot: "project-menu",
		alt: "商品の行末の「…」を開いた画面",
	},
	{
		name: "参照を確認して削除",
		text: "参照しているシーンやマテリアルを表示し、元のファイルは保管",
		shot: "project-remove",
		alt: "商品を参照している2件のファイルを表示した削除の確認画面",
	},
	{
		name: "導入方法の変更",
		text: "Assets と Packages を切り替える手順を案内",
		shot: "project-move",
		alt: "Assets 導入から Packages 導入に移す手順の画面",
	},
]
export const sets: ShotItem[] = [
	{
		name: "セット",
		text: "アバター、衣装、髪型、小物の組み合わせ",
		shot: "set",
		alt: "5件の商品とメモを登録したセットの画面",
	},
	{
		name: "バージョンの固定",
		text: "商品ごとに最新か特定のバージョンかを選択",
		shot: "set-version",
		alt: "セットの商品のバージョンを選ぶメニューを開いた画面",
	},
	{
		name: "まとめて導入",
		text: "選んだプロジェクトに一括で導入",
		shot: "set-install",
		alt: "セットの商品をまとめて導入する画面",
	},
]
export const support: [string, string | true, string | true][] = [
	["保管、分類、検索、旧バージョンの保持", true, true],
	["Packages 導入（VCC・ALCOM）", true, true],
	["Assets 導入", true, true],
	["プロジェクトの照合、更新、削除", true, true],
	["セットでまとめて導入", true, true],
	["利用規約（VN3 ライセンス）の読み取り", "PDF の同梱時", "PDF の同梱時"],
	["新しいバージョンの確認", "確認日を記録して手動", "自動で確認して通知"],
	["ダウンロードしていないバージョンの判別", "対象外", true],
]
export const others = [
	{
		title: "アバター辞書",
		text: "アバターの名前と別名を登録し、ファイル名や商品名から対応アバターを検出します。",
		link: "/guide/organize#アバター辞書",
		shot: "dictionary",
		alt: "アバターの名前と別名を登録した辞書の画面",
	},
	{
		title: "旧バージョンの保管",
		text: "新しいバージョンの登録後も以前のバージョンを保管しています。VCC・ALCOM ではプロジェクトごとにバージョンを選択できます。",
		link: "/guide/register",
		shot: "panel-versions",
		alt: "1つの商品に登録した3つのバージョン",
	},
	{
		title: "ZIP の内容確認",
		text: "ZIP を展開せずにファイル構成と同梱の説明書を表示します。",
		link: "/guide/assets",
		shot: "files-doc",
		alt: "ZIP の構成を階層で表示し、説明書を開いた画面",
	},
	{
		title: "更新の確認",
		text: "最終確認日の古い順に商品を表示し、選択した商品ページをまとめて開きます。",
		link: "/guide/update",
		shot: "check-open",
		alt: "更新の確認の画面",
	},
	{
		title: "利用規約の読み取り",
		text: "同梱の VN3 ライセンスの PDF を読み取り、改変や配信の可否を一覧で表示します。",
		link: "/guide/licenses",
		shot: "license",
		alt: "VN3 ライセンスの項目ごとの可否を表示した利用規約の画面",
	},
	{
		title: "About と Change Log",
		text: "左上のバージョンの番号から新しいバージョンを確認し、バージョンごとの変更点を表示します。",
		link: "/guide/screen#about",
		shot: "about",
		alt: "バージョン、更新、Change Log、免責を表示した About の画面",
	},
] as const
export const problems: { before: string; after: string; link: string; shot: ShotItem["shot"]; alt: string }[] = [
	{
		before: "購入した ZIP がダウンロードフォルダに残り、どの商品のファイルか判別できない",
		after: "商品名、ショップ名、画像を付けて保管し、対応アバターやタグで検索",
		link: "/guide/organize",
		shot: "plain",
		alt: "画像と商品名で並んだ商品の一覧",
	},
	{
		before: "unitypackage を手動で導入すると、導入したバージョンの確認と削除が困難",
		after: "VPM のパッケージに変換し、バージョンの選択と削除を VCC・ALCOM で実行",
		link: "/guide/packages",
		shot: "alcom-view",
		alt: "VCC・ALCOM に「ショップ名 | 商品名」で並んだパッケージ",
	},
	{
		before: "Assets に入れた素材のバージョンが分からず、不要になっても消すファイルを判別できない",
		after: "プロジェクトを照合し、導入済みのバージョンの確認、更新、参照を確認した削除を実行",
		link: "/guide/projects",
		shot: "project",
		alt: "プロジェクトに導入済みの商品とバージョンの一覧",
	},
	{
		before: "購入した商品が増え、更新を確認していない期間が不明",
		after: "最終確認日を商品ごとに記録し、古い順に表示",
		link: "/guide/update",
		shot: "check",
		alt: "最終確認日の古い順に並んだ更新の確認の一覧",
	},
	{
		before: "素材を更新した後、改変中のアバターに必要な旧バージョンが見つからない",
		after: "新しいバージョンの登録後も旧バージョンを保管し、VCC・ALCOM で選択",
		link: "/guide/register",
		shot: "panel-versions",
		alt: "1つの商品に登録した3つのバージョン",
	},
	{
		before: "衣装、髪型、小物の組み合わせを、プロジェクトを作るたびに1つずつ導入",
		after: "組み合わせをセットに保存し、バージョンを固定してまとめて導入",
		link: "/guide/sets",
		shot: "set",
		alt: "5件の商品を登録したセット",
	},
	{
		before: "商品ごとに利用規約の PDF を開かないと、改変や配信の可否が分からない",
		after: "同梱の VN3 ライセンスを読み取り、可否の表示と絞り込み",
		link: "/guide/licenses",
		shot: "license",
		alt: "VN3 ライセンスの項目ごとの可否",
	},
]
