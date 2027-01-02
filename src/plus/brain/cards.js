/**
 * @fileoverview 人机头脑 - 酒：喝了能多砍下一个人、或者反正留不住才喝
 * @description 本体把每张牌的估分写在 lib.card[牌名].ai 里。这里只接管用新打法的角色，别的照旧。
 */
import { lib, game, get, _status } from "noname";
import { smart, isFoe, toughness, dodgeOdds, capsDamage } from "./sense.js";

/** 喝了酒再出杀，最好的一刀值多少。没有值得的返回 null */
export function bestDrunkSlash(player, jiu) {
	if (!player.isPhaseUsing() || player.hasSkill("jiu") || player.getCardUsable("sha") <= 0) return null;
	const slashes = player.getCards("hs").filter(card => card !== jiu && get.name(card, player) === "sha" && lib.filter.cardEnabled(card, player));
	if (!slashes.length) return null;
	let best = null;
	for (const card of slashes) {
		for (const target of game.players) {
			if (target === player || !isFoe(player, target) || !player.canUse(card, target, null, true) || capsDamage(player, target, card)) continue;
			if (get.effect(target, card, player, player) <= 0) continue;
			const hit = 1 - dodgeOdds(player, target, card) * 0.85;
			const left = toughness(target);
			// 本来一刀就够的不用喝；喝了刚好能带走的最值
			const worth = left <= 1 ? 0.3 : left === 2 ? 3.4 : 1.5;
			const score = hit * worth;
			if (!best || score > best.score) best = { card, target, score, left, hit };
		}
	}
	return best;
}

/** 这张酒留在手里值多少：快没血的时候它是一条命 */
function jiuKeep(player) {
	if (player.needsToDiscard() > 0) return 0.25;
	const spare = player.countCards("hs", card => ["jiu", "tao"].includes(get.name(card, player))) - 1;
	const need = player.hp <= 1 ? 2.2 : player.hp === 2 ? 1.2 : 0.7;
	return need / (1 + spare);
}

function teachJiu() {
	const info = lib.card.jiu?.ai;
	if (!info) return;
	const { order } = info;
	const { target: result } = info.result;
	const worthIt = (player, card) => {
		const plan = bestDrunkSlash(player, card);
		return !!plan && plan.score > jiuKeep(player);
	};
	info.order = (item, player = _status.event.player) => {
		if (!smart(player) || _status.event.dying) return typeof order === "function" ? order(item, player) : order;
		return worthIt(player, item) ? get.order({ name: "sha" }, player) + 0.2 : 0;
	};
	info.result.target = (player, target, card) => {
		if (!smart(player) || !target || target.isDying() || target !== player) return result(player, target, card);
		return worthIt(player, get.itemtype(card) === "card" ? card : card?.cards?.[0]) ? 1 : 0;
	};
}

export function setupCards() {
	teachJiu();
}
