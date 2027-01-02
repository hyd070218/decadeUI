/**
 * @fileoverview 人机头脑 - 一次想好再动手：有的技能要挑一组牌，本体一张一张问，这里先想好整组
 */
import { _status } from "noname";

let plan = { event: null, key: "", cards: [] };

/** 同一次出手里只想一次。size 变了（摸牌弃牌）就重想 */
export function bestPlan(player, key, think) {
	const event = _status.event;
	const size = player.countCards("he");
	if (plan.event !== event || plan.key !== key || plan.player !== player || plan.size !== size) {
		plan = { event, key, player, size, cards: [] };
		plan.cards = think();
	}
	return plan.cards;
}

/** 按 keyOf 分组，返回各组 */
export function groupBy(list, keyOf) {
	const groups = new Map();
	for (const item of list) {
		const key = keyOf(item);
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key).push(item);
	}
	return [...groups.values()];
}
