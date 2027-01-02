/**
 * @fileoverview 人机头脑 - 弃牌阶段：留哪几张
 * @description
 * 本体是一张一张看“应急有没有用”，于是攥着三四张闪，把杀、乐不思蜀、决斗全扔了，下回合没牌可打。
 * 这里按“再留一张这种牌还值多少”来挑：第一张闪很值钱，第三张就不如留一张能进攻的。
 */
import { game, get } from "noname";
import { beforeAsk } from "./asks.js";

/** 第一张、第二张、第三张……各值多少 */
const WORTH = {
	tao: [8, 7, 6, 5],
	shan: [7, 4.2, 2, 0.8],
	wuxie: [6, 4.2, 3, 2],
	sha: [5, 2.4, 1, 0.5],
	jiu: [4, 2.2, 1],
	wuzhong: [5.5, 5],
	lebu: [5.2, 3],
	shunshou: [4.8, 3.2, 2],
	guohe: [4.6, 3, 2],
	bingliang: [4.4, 2.5],
	juedou: [4, 2.6, 1.5],
	nanman: [3.8, 3],
	wanjian: [3.8, 3],
	huogong: [2, 1],
	tiesuo: [1.8, 1],
	jiedao: [1.6, 0.8],
	taoyuan: [2, 1],
	wugu: [1.5, 1],
	shandian: [0.5, 0.3],
};

function worthOf(player, card, index) {
	const name = get.name(card, player);
	const row = WORTH[name];
	let worth;
	if (get.type(card) === "equip") worth = player.hasEmptySlot(get.subtype(card)) ? 3.5 : 1;
	else if (row) worth = row[Math.min(index, row.length - 1)];
	else worth = get.useful(card, player);
	if (player.hp <= 1 && ["shan", "jiu"].includes(name)) worth += 1.5;
	else if (player.hp >= 4 && name === "shan" && index) worth -= 0.5;
	const modded = game.checkMod(player, card, worth, "aiUseful", player);
	return typeof modded === "number" ? modded : worth;
}

/** 给每张手牌排个价，越该留的越高 */
function appraise(player, cards) {
	const prices = new Map();
	const seen = {};
	// 同名的牌里，本来就更好的那张（火杀、雷杀、红桃）算头一张
	const sorted = [...cards].sort((a, b) => get.value(b, player) - get.value(a, player));
	for (const card of sorted) {
		const name = get.name(card, player);
		seen[name] = (seen[name] ?? -1) + 1;
		prices.set(card, worthOf(player, card, seen[name]));
	}
	return prices;
}

export function setupKeep() {
	beforeAsk((event, player) => {
		if (event.name !== "chooseToDiscard" || event.parent?.name !== "phaseDiscard") return;
		const prices = appraise(player, player.getCards("h"));
		event.ai = card => -(prices.get(card) ?? get.useful(card, player));
	});
}
