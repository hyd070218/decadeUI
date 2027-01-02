/**
 * @fileoverview 人机头脑 - 连招技：先打哪张、再接哪张
 * @description
 * 威系列好几名武将的技能要“先用一张甲、紧接着用一张乙”才触发。本体只会在甲已经打出去以后把乙往前提，
 * 不会为了连招先把甲打出来，也常常一上手就把乙浪费掉。这里补上“先甲后乙”的打算。
 */
import { lib, game, get } from "noname";
import { foesOf } from "./sense.js";
import { handOf, playable } from "./hand.js";

const isEquip = card => get.type(card) === "equip";
const isTrick = card => get.type2(card) === "trick";
const isBlack = (card, player) => get.color(card, player) === "black";
const isDamage = card => get.is.damageCard(card);
const isSlash = (card, player) => get.name(card, player) === "sha";
const isWeapon = card => isEquip(card) && (get.subtypes(card) ?? []).includes("equip1");

/** 这张牌用出去是不是只有一个目标 */
function singleTarget(card) {
	const info = get.info(card, false);
	if (!info || isEquip(card)) return true;
	const range = get.select(info.selectTarget ?? 1);
	return range[1] === 1 || (range[1] === -1 && info.toself);
}

const canHit = player => foesOf(player).some(target => player.canUse({ name: "sha", isCard: true }, target, false, false));
const ridersOn = player => foesOf(player).map(target => [target, target.countMark("dchuirui")]);

/**
 * 每条：第一张要什么、第二张要什么、打成了大约值几张牌
 * @type {Record<string, { first: Function, second: Function, worth: (player: object) => number, last?: (event: object) => boolean }>}
 */
const COMBOS = {
	// 威吕布【霸关】单目标牌 + 武器牌：手牌当一张重杀
	dcbaguan: {
		first: singleTarget,
		second: isWeapon,
		last: event => event.targets?.length === 1,
		worth: player => (canHit(player) ? Math.min(4, player.countCards("hs") - 1) : 0),
	},
	// 威张辽【破戎】伤害牌 + 杀：多结算一次，还能拿牌
	dcporong: { first: isDamage, second: isSlash, worth: () => 3.5 },
	// 威马超【极斩】装备牌 + 黑色牌
	dcjizhan: { first: isEquip, second: isBlack, worth: player => 2 + player.getHistory("useSkill", event => event.skill === "dcjizhan").length },
	// 威马腾【骁贲】伤害牌 + 非基本牌：引爆“骑”
	dcxiaoben: {
		first: isDamage,
		second: (card, player) => get.type(card, player) !== "basic",
		worth: player => (ridersOn(player).some(([target, count]) => count > 3 || (count && target.hp <= count)) ? 6 : ridersOn(player).some(([, count]) => count) ? 1.5 : 0),
	},
	// 威董卓【据陲】装备牌 + 锦囊牌
	dcjuchui: { first: isEquip, second: isTrick, worth: () => 2 },
	// 威公孙瓒【追讨】黑色牌 + 伤害牌
	dczhuitao: {
		first: isBlack,
		second: isDamage,
		worth: player => (game.hasPlayer(target => target !== player && !player.getStorage("dczhuitao_effect").includes(target)) ? 3 : 0),
	},
};

/** 接得上第二张：两张都是杀的时候，还得有第二次出杀的机会 */
const follows = (player, card, next) => playable(player, next) && !(isSlash(card, player) && isSlash(next, player) && player.getCardUsable("sha") < 2 && !next.hasGaintag?.("dcyuxi"));

function comboGain(skill, player, card) {
	const { first, second, last, worth } = COMBOS[skill];
	const used = lib.skill.dcjianying?.getLastUsed?.(player);
	const ready = !!used?.card && !used[skill] && (last ? last(used) : first(used.card, player));
	const rest = () => handOf(player, card).some(next => second(next, player) && follows(player, card, next));
	if (ready) {
		if (second(card, player)) return worth(player);
		// 第一张已经打出去了，先别用不相干的牌断掉
		return !first(card, player) && rest() ? -1 : 0;
	}
	return first(card, player) && rest() ? worth(player) * 0.6 : 0;
}

export const COMBO_GAINS = Object.fromEntries(Object.keys(COMBOS).map(skill => [skill, (player, card) => comboGain(skill, player, card)]));
