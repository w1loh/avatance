<template>
	<div class="pref">
		<h3>
			種類<HelpTip
				:text="`商品の分類です。名前を変更すると、設定済みの商品にも反映します。削除すると、その種類の商品は未設定になります。${AVATAR_SCOPE_TIP}`"
			/>
		</h3>
		<DefinitionList kind="categories" label="種類" />
	</div>
	<div class="pref">
		<h3>
			タグ<HelpTip
				text="分類用の自由な語句です。名前を変更すると、設定済みの商品にも反映します。削除すると、すべての商品から除外します。"
			/>
		</h3>
		<DefinitionList kind="tags" label="タグ" />
	</div>
</template>
