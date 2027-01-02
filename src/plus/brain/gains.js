/**
 * @fileoverview 人机头脑 - 用牌的添头：用一张牌，技能会跟着赚牌（或者亏牌）的那几名武将
 * @description
 * 每条写的是：用这张牌，除了牌本身的效果，技能大约还能多赚几张牌（折成“张”，可以是小数，亏了写负数）。
 * 出牌时按它把牌往前排。只收“先后顺序错了就白白亏掉”的：给“用什么都摸牌”的武将加添头，
 * 对打三百局没有变强（反而略差），所以不收。
 */
import { get } from "noname";
import { report } from "../guard/faults.js";
import { COMBO_GAINS } from "./combos.js";
import { handOf, numberOf } from "./hand.js";

const tagged = (card, tag) => get.itemtype(card) === "card" && card.hasGaintag?.(tag);

/** @type {Record<string, (player: object, card: object) => number>} */
const GAINS = {
	// 乐貂蝉【低讴】用“檀板”牌能跟着用一张别的
	dcdiou: (player, card) => (tagged(card, "dctanban") && handOf(player, card).some(other => !tagged(other, "dctanban")) ? 3 : 0),
	// 武皇甫嵩【连捷】用手里点数最小的牌，能把手牌摸满
	dclianjie: (player, card) => {
		const rest = handOf(player, card);
		const number = numberOf(card, player);
		if (!rest.length || !number || rest.some(other => numberOf(other, player) < number)) return 0;
		return Math.max(0, player.maxHp - rest.length) + 0.5;
	},
	// 谋沮授【募往】每回合第一张基本牌或锦囊会回到手里
	dcsbmuwang: (player, card) => (["basic", "trick"].includes(get.type(card)) && !player.getHistory("useSkill", evt => evt.skill === "dcsbmuwang").length ? 1 : 0),
	// 谋曹昂【质亡】结束阶段把装备全弃了摸一大把：一回合装一件就够，别的留着下回合用
	dcsbzhiwang: (player, card) => (get.type(card) === "equip" && player.countCards("e") && player.needsToDiscard() <= 0 ? -9 : 0),
	// 谋邓艾【骤袭】会把桃一起弃掉，受了伤先吃
	dcsbzhouxi: (player, card) => (get.name(card, player) === "tao" && player.isDamaged() && !player.getStat("skill").dcsbzhouxi ? 2.5 : 0),
	// 谋司马师【散士】“死士”牌不能被响应，有的话先拿它去砍
	dcsanshi: (player, card) => (get.name(card, player) === "sha" && card.storage?.dcsanshi ? 0.3 : 0),
	...COMBO_GAINS,
};

/** 现在用这张牌，技能还能多赚几张 */
export function gainOf(player, card) {
	if (!card || typeof card !== "object") return 0;
	let sum = 0;
	for (const skill of player.getSkills()) {
		const gain = GAINS[skill];
		if (!gain || player.isTempBanned?.(skill)) continue;
		try {
			sum += gain(player, card) || 0;
		} catch (error) {
			// 技能的写法跟着本体变了，就当没有添头
			report("人机头脑", error, { skill: `${skill}/添头`, quiet: true });
		}
	}
	return sum;
}
