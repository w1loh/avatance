<script setup lang="ts">
import { withBase } from "vitepress"
import { onBeforeUnmount, onMounted, ref } from "vue"
import AlcomFigure from "./AlcomFigure.vue"
import AppShot from "./AppShot.vue"
import { plainArt } from "./art"
import CtaButtons from "./CtaButtons.vue"
import FlowFigure from "./FlowFigure.vue"
import IndexFigure from "./IndexFigure.vue"
import IndexSequence from "./IndexSequence.vue"
import { adds, limits, manages, others, packages, problems, projects, sets } from "./landing"
import LogoMark from "./LogoMark.vue"
import { animate } from "./motion"
import ShotSwitch from "./ShotSwitch.vue"
import SupportTable from "./SupportTable.vue"
import UnityFigure from "./UnityFigure.vue"

const root = ref<HTMLElement>()
const place = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => ({
	left: `${x / 19.2}%`,
	top: `${y / 12}%`,
	width: `${w / 19.2}%`,
	height: `${h / 12}%`,
	"--size": `${(1920 / w) * 100}% ${(1200 / h) * 100}%`,
	"--at": `${(x / (1920 - w)) * 100}% ${(y / (1200 - h)) * 100}%`,
})
const tiles = [267, 623, 977].flatMap((y) =>
	[342, 603, 862, 1123].map((x) => place({ x, y, w: 228, h: y > 900 ? 223 : 228 })),
)
const art = plainArt()
let stop: (() => void) | undefined
onMounted(() => {
	stop = animate(root.value!)
})
onBeforeUnmount(() => stop?.())
</script>

<template>
	<div ref="root" class="landing">
		<section id="top" class="scene hero">
			<div class="copy">
				<LogoMark class="mark" />
				<h1>有料アイテムも<br />整理・検索<br />バージョン管理</h1>
				<p>
					Avatance（アバタンス）は購入した VRChat 向け素材を PC 内に保管し、Unity
					のプロジェクトへの導入から更新、削除までを管理する Windows 用アプリです。
				</p>
				<CtaButtons />
				<small>Windows 用・MIT・<a :href="withBase('/reference/about')">非公式</a></small>
			</div>
			<div class="stage" :style="art">
				<AppShot
					name="plain"
					alt="Avatance の商品一覧。画像付きの素材が種類と対応アバターで分類されている"
					eager
				/>
				<div class="tiles" aria-hidden="true">
					<i v-for="(t, i) in tiles" :key="i" class="slot" :style="t" />
					<i v-for="(t, i) in tiles" :key="i" class="tile" :style="t" />
				</div>
			</div>
		</section>

		<section id="problems" class="scene problems">
			<h2>解決する課題</h2>
			<ul>
				<li v-for="p in problems" :key="p.link">
					<p>{{ p.before }}</p>
					<i aria-hidden="true" /><a :href="withBase(p.link)">{{ p.after }}</a>
				</li>
			</ul>
		</section>

		<section id="flow" class="scene flow">
			<h2>購入から導入までの流れ</h2>
			<FlowFigure />
		</section>

		<ShotSwitch
			id="add"
			title="パッケージの追加"
			label="追加の方法"
			link="/guide/register"
			more="素材の登録の手順"
			:items="adds"
		>
			BOOTH
			でダウンロードすると拡張が検知し、商品名とショップ名を付けて「未整理」に取り込みます。ファイルやフォルダのドロップ、.avatance
			による新しいバージョンの自動の取得にも対応しています。
		</ShotSwitch>

		<ShotSwitch
			id="search"
			title="高度なパッケージ管理"
			label="管理の機能"
			link="/guide/organize"
			more="整理と検索の手順"
			:items="packages"
		>
			対応アバター、種類、タグ、利用規約、使っているプロジェクト、ショップ、状態、追加した期間の8つの条件を組み合わせて絞り込みます。検索語は商品名のほか、ZIP
			のファイル名とメモも対象です。選択した商品はまとめて分類できます。
		</ShotSwitch>

		<ShotSwitch
			id="manage"
			title="プロジェクト管理"
			label="プロジェクトの一覧の機能"
			link="/guide/projects"
			more="プロジェクトの管理の手順"
			:items="projects"
		>
			Unity
			のプロジェクトを一覧で管理します。お気に入りとメモ、使っているアバター、更新が必要な商品の件数を表示し、「すべて照合」でまとめて照合します。Unity
			を使っていない間は自動で照合し直します。
		</ShotSwitch>

		<section id="alcom" class="scene stack">
			<div class="copy">
				<h2>Packages 導入（VCC・ALCOM）</h2>
				<p>
					スイッチの操作によりすべての商品、またはショップごとの商品を VCC・ALCOM
					に一括登録します。購入の多いショップは独立した仮想リポジトリに分割できます。VCC・ALCOM
					での表示名は「ショップ名 | 商品名」です。
				</p>
				<a :href="withBase('/guide/packages')">Packages 導入の手順</a>
			</div>
			<AlcomFigure />
		</section>

		<section id="unity" class="scene stack">
			<div class="copy">
				<h2>Assets 導入（Avatance）</h2>
				<p>
					ZIP を展開せずに、導入先と unitypackage を選ぶだけで導入します。起動中の Unity
					にはまとめて送信し、終了済みのプロジェクトにはファイルを比較してから配置します。上書き前のファイルは保管しています。
				</p>
				<a :href="withBase('/guide/assets')">Assets 導入の手順</a>
			</div>
			<UnityFigure />
		</section>

		<ShotSwitch
			id="sets"
			title="組み合わせをまとめて導入"
			label="セットの操作"
			link="/guide/sets"
			more="セットの使い方"
			:items="sets"
		>
			アバター、衣装、髪型、小物などの組み合わせを「セット」に保存し、プロジェクトにまとめて導入します。導入済みのプロジェクトからそのままセットを作ることもできます。
		</ShotSwitch>

		<ShotSwitch
			id="projects"
			title="導入済みの素材の管理"
			label="プロジェクトの操作"
			link="/guide/projects"
			more="プロジェクトの照合の手順"
			:items="manages"
		>
			Unity のプロジェクトを照合し、導入済みの商品とバージョンを一覧で表示します。Assets
			導入した素材の更新、再導入、削除も Avatance で実行します。
		</ShotSwitch>
		<section id="plain" class="scene stack">
			<div class="copy">
				<h2>Avatance 形式に未対応の商品も</h2>
				<p>
					販売者が Avatance に対応していない商品も、BOOTH の ZIP
					をドロップするだけで商品名とバージョンを推定して登録します。整理、導入、照合はすべての商品で使用できます。
				</p>
				<a :href="withBase('/guide/register')">素材の登録の手順</a>
			</div>
			<SupportTable />
		</section>

		<section id="index" class="scene stack">
			<div class="copy">
				<h2>公開インデックス機能による有料アセットの自動更新</h2>
				<p>
					販売者が新しいバージョンの情報を公開すると、購入者の Avatance が1日1回自動で確認します。公開先は
					Avatance から自動で公開できる Cloudflare が標準で、GitHub
					Pages、Netlify、ロリポップ！デプロイナウも使えます。公開する情報は看板、BOOTH
					はロッカーに相当します。有料のファイルはロッカーに残り、更新時に購入者のログインで取得しています。
				</p>
				<a :href="withBase('/guide/distribution')">配布インデックスの使用方法</a>
			</div>
			<IndexFigure />
		</section>

		<section id="sequence" class="scene stack">
			<div class="copy">
				<h2>公開から更新までの順序</h2>
				<p>利用者の操作は VCC・ALCOM での更新のみです。ファイルの取得から照合、組立までは自動で進みます。</p>
				<a :href="withBase('/seller/quickstart')">販売者向けクイックスタート</a>
			</div>
			<IndexSequence />
		</section>

		<section id="others" class="scene others">
			<h2>その他の機能</h2>
			<ul>
				<li v-for="o in others" :key="o.title">
					<h3><a :href="withBase(o.link)">{{ o.title }}</a></h3>
					<p>{{ o.text }}</p>
					<AppShot :name="o.shot" :alt="o.alt" />
				</li>
			</ul>
		</section>

		<section id="limits" class="scene limits">
			<h2>対象外の機能</h2>
			<dl>
				<div v-for="l in limits" :key="l.title">
					<dt>{{ l.title }}</dt>
					<dd>{{ l.text }}</dd>
				</div>
			</dl>
		</section>

		<section id="about" class="scene about">
			<div class="copy">
				<LogoMark class="mark" />
				<h2>Avatance</h2>
				<CtaButtons />
			</div>
			<dl>
				<div>
					<dt>保存先と通信</dt>
					<dd>
						素材、商品情報、メモは使用中の PC にのみ保存しています。拡張が読み取った内容の送信先も同じ PC の
						Avatance に限定しています。BOOTH の Cookie とパスワードは読み取っていません。<a
							:href="withBase('/reference/privacy')"
							>データと通信</a
						>
					</dd>
				</div>
				<div>
					<dt>免責</dt>
					<dd>
						個人が開発している非公式のアプリです。ALCOM、VRChat
						とは一切関係がありません。VRChat、BOOTH、Unity などの名称は各権利者の商標または登録商標です。
					</dd>
				</div>
				<div>
					<dt>AI の利用</dt>
					<dd>
						このパッケージ管理ツールは AI の支援により構成されています。<br />使用されたワールドは AI Usage
						にチェックを入れてください。
					</dd>
				</div>
				<div>
					<dt>ライセンス</dt>
					<dd>
						MIT License<a href="https://mit-license.org/">全文</a
						><a :href="withBase('/reference/about')">免責とライセンス</a
						><a href="https://github.com/w1loh/avatance">GitHub</a>
					</dd>
				</div>
				<div>
					<dt>作者</dt>
					<dd>
						w1loh<a href="https://dev.w1loh.com">ウェブサイト</a><a href="mailto:dev@w1loh.com">メール</a
						><a href="https://mixi.social/@w1loh">mixi2</a>
					</dd>
				</div>
			</dl>
		</section>
	</div>
</template>
