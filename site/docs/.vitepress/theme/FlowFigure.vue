<script setup lang="ts">
import { plainArt } from "./art"
import Icon from "./Icon.vue"

const files = ["ロングコート_v1.1.zip", "ロングコート.avatance.zip"]
const ways = [
	{ id: "1a", name: "ファイルをドロップ", text: "ZIP、unitypackage、フォルダを画面にドロップ" },
	{ id: "1b", name: "ダウンロードの検知", text: "BOOTH でのダウンロードを拡張が検知し、商品名と画像とともに取込" },
	{ id: "1c", name: ".avatance", text: "対応する商品は、新しいバージョンを自動で確認して取得" },
]
const art = plainArt()
</script>

<template>
	<div class="flow-figure" :style="art">
		<div class="flow-step">
			<header><em>1</em><b>Avatance に追加</b></header>
			<p>購入した素材を3つの方法で取り込みます。どの方法でも「未整理」に届きます。</p>
			<div
				class="app"
				role="img"
				aria-label="ファイルのドロップ、拡張によるダウンロードの検知、.avatance による自動の取得の3つの追加方法"
			>
				<div class="app-head"><Icon name="plus" /><strong>追加の方法</strong></div>
				<div v-for="w in ways" :key="w.id" class="app-way">
					<em>{{ w.id }}</em><span><strong>{{ w.name }}</strong><small>{{ w.text }}</small></span>
				</div>
			</div>
		</div>
		<div class="flow-arrow"><i /><span>取込</span></div>
		<div class="flow-step">
			<header><em>2</em><b>整理して保管</b></header>
			<p>商品とバージョンを登録し、フォルダ、タグ、対応アバター、セットで整理します。</p>
			<div
				class="app"
				role="img"
				aria-label="Avatance の未整理の2つのファイルを登録し、ロングコート 1.1.0 を自動更新の対象として保管する"
			>
				<div class="app-head"><Icon name="inbox" /><strong>未整理</strong><small>2</small></div>
				<div v-for="f in files" :key="f" class="app-file">
					<u><Icon name="check" /></u>{{ f }}
				</div>
				<div class="app-press">
					<span><Icon name="pack" />登録</span>
				</div>
				<div class="app-item">
					<i class="thumb" /><span><strong>ロングコート</strong><small>自動更新</small></span
					><span><strong>1.1.0</strong><small>1.0.2</small></span>
				</div>
			</div>
		</div>
		<div class="flow-arrow"><i /><span>どちらかで導入</span></div>
		<div class="flow-step">
			<header><em>3</em><b>プロジェクトに導入</b></header>
			<p>VCC・ALCOM から <code>Packages</code> に、または Avatance から <code>Assets</code> に導入します。</p>
			<div class="flow-pair">
				<div
					class="alcom mini"
					role="img"
					aria-label="ALCOM のパッケージ管理にショップC | ロングコート 1.1.0 を表示する"
				>
					<div class="alcom-head"><strong>パッケージ管理</strong><small>ALCOM</small></div>
					<div class="alcom-line">
						<i class="tick" /><span
							><strong>ショップC | ロングコート</strong><small>local.avatance.3f9c…</small></span
						><em>1.1.0</em><Icon name="plus" />
					</div>
				</div>
				<span class="or">または</span>
				<div class="app mini" role="img" aria-label="Avatance の Assets 導入でロングコートを選択する">
					<div class="app-head"><Icon name="pack" /><strong>Assets 導入</strong><small>Avatance</small></div>
					<div class="app-file">
						<u><Icon name="check" /></u>ロングコート.unitypackage
					</div>
					<div class="app-item">
						<span><small>導入先</small><strong>アバターA 冬服</strong></span
						><span><small>起動中は Unity に送信</small></span>
					</div>
				</div>
			</div>
		</div>
		<div class="flow-arrow"><i /><span>照合</span></div>
		<div class="flow-step">
			<header><em>4</em><b>導入済みの素材を管理</b></header>
			<p>プロジェクトを照合し、導入済みのバージョンの確認、更新、削除を行います。</p>
			<div class="app" role="img" aria-label="アバターA 冬服に導入済みの2つの商品と、すべて更新のボタン">
				<div class="app-head"><strong>アバターA 冬服</strong><small>2022.3.22f1</small></div>
				<div class="app-item">
					<i class="thumb" /><span><strong>ロングコート</strong><small>Packages</small></span
					><span><strong>1.1.0</strong><small class="linked">最新</small></span>
				</div>
				<div class="app-item">
					<i class="thumb other" /><span><strong>丸眼鏡</strong><small>Assets</small></span
					><span><strong>1.0</strong><small>手持ち: 1.1</small></span>
				</div>
				<div class="app-press last">
					<span><Icon name="up" />すべて更新</span>
				</div>
			</div>
		</div>
	</div>
</template>
