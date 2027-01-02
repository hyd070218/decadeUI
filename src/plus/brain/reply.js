/**
 * @fileoverview 人机头脑 - 别人出牌时：无懈可击留给要紧的牌
 * @description 本体只要有一点好处就把【无懈可击】交出去，于是被拆一张手牌也要无懈，等【乐不思蜀】来了手里就空了。
 */
import { get } from "noname";
import { beforeAsk } from "./asks.js";
import { isFoe, toughness } from "./sense.js";

/** 这张锦囊要是生效，被它打到的一方亏几张牌（-1 表示不归这里管，照本体的来） */
function stakes(player, name, target) {
	const hp = target ? toughness(target) : 4;
	const danger = hp <= 1 ? 6 : hp === 2 ? 1.6 : 0;
	switch (name) {
		case "tiesuo":
			return 0.3;
		case "wugu":
			return 0.8;
		case "huogong":
			return 0.7 + danger / 2;
		case "guohe":
			return target.countCards("e", card => get.value(card, target) >= 7) || target.countCards("he") <= 1 ? 1.5 : 1;
		case "jiedao":
			return 1;
		case "shunshou":
			return 1.8;
		case "nanman":
		case "wanjian": {
			const answer = name === "nanman" ? "sha" : "shan";
			return target === player && player.countCards("hs", card => get.name(card, player) === answer) ? 1 : 1.8 + danger;
		}
		default:
			return -1;
	}
}

/** 手里这张无懈留着值几张牌 */
function price(player) {
	const spare = player.countCards("hs", card => get.name(card, player) === "wuxie") - 1;
	const full = player.countCards("h") - player.getHandcardLimit();
	return 1.3 / (1 + spare) - (full > 0 ? 0.35 : 0);
}

export function thinkWuxie(event, player) {
	const map = event.info_map;
	if (!map || map.isJudge || event.type !== "wuxie" || typeof event.ai1 !== "function") return;
	const { ai1 } = event;
	event.ai1 = function (...args) {
		const base = ai1.apply(this, args);
		const target = map.target;
		// 护着自己人、挡对手的伤害和拆顺时才算账；抢无懈、无中生有、乐不思蜀照本体的来
		if (!(base > 0) || map.state < 0 || !target || isFoe(player, target)) return base;
		const worth = stakes(player, get.name(map.card), target);
		return worth < 0 || worth > price(player) ? base : 0;
	};
}

export function setupReply() {
	beforeAsk((event, player) => {
		if (event.name === "chooseToUse" && event.type === "wuxie") thinkWuxie(event, player);
	});
}
