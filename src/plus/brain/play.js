/**
 * @fileoverview 人机头脑 - 出牌阶段：先出哪张、打给谁
 * @description
 * 本体每一步都是给所有能用的牌打个分、挑最高的。这里在它的分数上再加几条人人都懂的道理：
 * 能摸牌的先用；先后顺序有讲究的技能（连招之类）按讲究的来；不拿伤害牌打队友；拖得太久就别再互相观望。
 */
import { ai, game, get, ui, _status } from "noname";
import { foesOf, isFoe, isMate, smart, toughness } from "./sense.js";
import { gainOf } from "./gains.js";

const isPlay = event => event?.name === "chooseToUse" && event.type === "phase";

/** 一张牌的添头，折成出牌先后分 */
const GAIN_ORDER = 2.5;
/** 打了这么多轮还没分胜负，就算拖得太久 */
const STALE = 15;
/** 直接摸牌的牌，先摸了再想别的 */
const DRAW_FIRST = new Set(["wuzhong"]);

function rank(player, item, base) {
	if (!item || typeof item === "string" || !(base > 0)) return base;
	let score = base + gainOf(player, item) * GAIN_ORDER;
	if (DRAW_FIRST.has(get.name(item, player))) score = Math.max(score, 9.6);
	return score;
}

/** 选中的这张牌是不是要逐个挑目标 */
function picksTarget(event) {
	const range = get.select(event.selectTarget);
	return range[1] > -1;
}

/** 眼下最该集火谁：离倒下最近、又最有威胁的那个 */
export function prey(player) {
	let best = null;
	for (const target of foesOf(player)) {
		const wall = toughness(target) + target.countCards("h") * 0.35 + (target.countCards("e", card => get.subtype(card) === "equip2") ? 0.5 : 0);
		const danger = Math.sqrt(Math.max(0.3, get.threaten(target, player)));
		const score = danger / Math.max(0.5, wall);
		if (!best || score > best.score) best = { target, score };
	}
	return best?.target;
}

function weigh(event, target, base) {
	const { player } = event;
	const card = get.card();
	if (!card) return base;
	const one = picksTarget(event);
	if (one && isMate(player, target) && get.tag(card, "damage")) return Math.min(base, 0);
	// 南蛮万箭会把自己人也打倒的时候先收着，除非这一下能把对手全放倒
	if (!one && base < 0 && get.tag(card, "damage") && isMate(player, target) && toughness(target) <= 1 && target.countCards("h") <= 2 && foesOf(player).some(foe => toughness(foe) > 1)) return -400;
	// 拖得太久就别再怕吃亏，不然两边都攥着牌，谁也不动手
	if (one && base <= 0 && game.roundNumber > STALE && isFoe(player, target) && get.tag(card, "damage") && base > (STALE - game.roundNumber) * 2) base = 0.5;
	// 添头只算一次：逐个挑的算在头一个目标上，全体的算在第一个人上
	if (one ? ui.selected.targets.length : target !== ui.selected.targets[0]) return base;
	const gain = gainOf(player, ui.selected.cards[0] ?? card);
	return gain ? base + gain * Math.max(1, get.attitude(player, player)) : base;
}

export function setupPlay() {
	const { chooseCard, chooseTarget } = ai.basic;
	ai.basic.chooseCard = function (check) {
		const event = _status.event;
		if (!isPlay(event) || event.skill || !smart(event.player)) return chooseCard.call(this, check);
		return chooseCard.call(this, (item, all) => rank(event.player, item, check(item, all)));
	};
	ai.basic.chooseTarget = function (check) {
		const event = _status.event;
		if (!isPlay(event) || !smart(event.player)) return chooseTarget.call(this, check);
		return chooseTarget.call(this, (target, all) => weigh(event, target, check(target, all)));
	};
}
