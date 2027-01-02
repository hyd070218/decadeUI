/**
 * @fileoverview 人机头脑 - 逐个武将的打法：本体里乱选、选反、从来不用的技能，在这里换成像样的选择
 * @description
 * 两种接法，都只管用新打法的角色，也都不改本体文件：
 * - teach：把技能自带的判断函数（check / order / result 之类）换成新的，老打法的角色仍走原来的；
 * - ASKS：技能发动中途问“选谁、选哪张、选哪项”时，在它开问之前把判断换掉。
 */
import { lib, game, get, ui, _status } from "noname";
import { report } from "../guard/faults.js";
import { beforeAsk } from "./asks.js";
import { bestPlan, groupBy } from "./plans.js";
import { handOf, numberOf, playable } from "./hand.js";
import { dodgeOdds, foesOf, isFoe, isMate, smart, toughness } from "./sense.js";

const DRAW = { name: "draw" };
const GUOHE = { name: "guohe_copy2" };
const SHUN = { name: "shunshou_copy2" };
const effect = (target, card, player) => get.effect(target, card, player, player);
const hurt = (player, target, nature) => get.damageEffect(target, player, player, nature);
const unit = player => Math.max(1, get.attitude(player, player));
/** 自己回合里还有几张目标是自己的牌能用（装备、无中生有、桃、酒） */
const selfCards = (player, except) =>
	handOf(player, except).filter(card => {
		const info = get.info(card);
		return playable(player, card) && (get.type(card) === "equip" || info?.toself);
	}).length;

/** 无中生有一张顶两张：它还能再翻出牌来 */
const selfWorth = player => selfCards(player) + handOf(player).filter(card => get.name(card, player) === "wuzhong" && playable(player, card)).length;

/** ---------- 开问之前换掉判断 ---------- */

/** @type {Record<string, Record<string, (event: object, player: object) => void>>} 技能 → 问法 → 怎么换 */
const ASKS = {
	// 【火攻】换一点伤害，别把桃、无中生有搭进去；能把人带走就另说
	huogong: {
		chooseToDiscard(event, player) {
			const old = event.ai;
			const { target } = event.parent;
			if (!target || toughness(target) <= 1) return;
			event.ai = card => old(card) - ({ tao: 6, wuzhong: 4, lebu: 2, wuxie: 2 }[get.name(card, player)] ?? 0);
		},
	},
	// 谋陆逊【隽谋】本体是随手抽一张、随便选一张还是两张
	dcsbjunmou: {
		chooseCard(event, player) {
			const limit = player.getStorage("dcsbjunmou", false);
			if (!limit) {
				event.ai = card => 9 - get.value(card) - (get.name(card, player) === "sha" ? 2 : 0);
				return;
			}
			event.ai = card => player.countCards("h", other => get.color(other) === get.color(card)) + 1;
		},
		chooseControl(event, player) {
			event.ai = () => (player.isPhaseUsing() && selfWorth(player) > 1 ? 0 : 1);
		},
		chooseTarget(event, player) {
			const both = !(player.isPhaseUsing() && selfCards(player) > 0);
			event.ai = target => (ui.selected.targets.length && !both ? 0 : effect(target, { name: "tiesuo" }, player));
		},
	},
	// 谋庞统【宏策】定下来就用一整局，摸三张最实在
	dcsbhongce: {
		chooseButton(event) {
			const old = event.ai;
			event.ai = button => ({ draw: 9, recast: 5, sha: 3 })[button.link] ?? old(button);
		},
	},
	// 威马腾【挥锐】先把“骑”放到对手头上，再用杀引出一串杀
	dchuirui: {
		chooseControl(event, player) {
			event.ai = () => {
				const { controls } = event;
				const slash = get.autoViewAs({ name: "sha", isCard: true }, "unsure");
				const marks = foesOf(player)
					.filter(target => player.canUse(slash, target, void 0, false) && effect(target, slash, player) > 0)
					.map(target => target.countMark("dchuirui"));
				const most = Math.max(0, ...marks);
				if (most > 1 && controls.includes("使用【杀】")) return "使用【杀】";
				if (player.hasMark("dchuirui") && controls.includes("移动“骑”") && foesOf(player).length) return "移动“骑”";
				if (most > 0 && controls.includes("使用【杀】")) return "使用【杀】";
				return "获得“骑”";
			};
		},
		chooseTarget(event, player) {
			event.ai = target => {
				if (!ui.selected.targets.length) return target === player ? 10 : isMate(player, target) ? 5 : 0.1;
				if (!isFoe(player, target)) return 0.1;
				return 5 + target.countMark("dchuirui") * 2 + 3 / Math.max(1, toughness(target));
			};
		},
	},
	// 威刘备【烈骧】本体会打自己队友；和对手一样多能废掉他下回合几张牌，比他多也好，比他少要掉血
	dcliexiang: {
		chooseTarget(event, player) {
			const { drawNum = 1, numx = player.countCards("h") } = event;
			event.ai = target => {
				if (!isFoe(player, target)) return 0;
				return liexiang(player, target, numx, drawNum);
			};
		},
		chooseCardTarget(event, player) {
			// 只把自己留不下的牌分给队友
			const spare = player.needsToDiscard() - handOf(player).filter(card => playable(player, card)).length;
			event.ai1 = card => (ui.selected.cards.length < spare && !playable(player, card) ? 9 - get.value(card) : 0);
			event.ai2 = target => (isMate(player, target) && !target.hasSkillTag("nogain") ? 5 : 0);
		},
	},
	// 威曹丕【肃纲】摸两倍最赚
	dcsugang: {
		chooseButton(event) {
			if (event.selectButton?.[1] !== 2) return;
			event.ai = button => ({ buff: 10, viewAs: 8, debuff: 0 })[button.link] ?? 0;
		},
	},
	// 威公孙瓒【追讨】本体忘了写判断，于是从来不发动
	dczhuitao: {
		chooseTarget(event, player) {
			event.ai = target => 2 + (isFoe(player, target) ? 3 + Math.max(0, effect(target, GUOHE, player)) + 2 / Math.max(1, toughness(target)) : 0);
		},
	},
	// 谋徐盛【勤强】连着用同色牌：伤害牌加伤害，最后一张再摸牌
	dcsbqinqiang: {
		chooseControl(event, player) {
			event.ai = () => {
				const use = event.getTrigger();
				const { controls, numx = 1 } = event;
				const rest = handOf(player, use.card).filter(card => get.color(card) === get.color(use.card) && playable(player, card));
				const targets = (use.targets ?? []).filter(target => effect(target, use.card, player) > 0 && isFoe(player, target));
				const more = rest.some(card => get.is.damageCard(card));
				if (controls.includes("选项一") && targets.length && (!more || targets.some(target => toughness(target) <= numx + 1))) return "选项一";
				if (controls.includes("选项二") && !rest.length) return "选项二";
				return "cancel2";
			};
		},
	},
	// 谋程普【拒战】本体把“有好处”判成了“不发动”
	dcsbjuzhan: {
		chooseToDiscard(event, player) {
			const use = event.triggerx;
			event.ai = card => {
				const gain = use.targets.reduce((sum, target) => sum + effect(target, use.card, player), 0);
				if (["tiesuo", "jiedao"].includes(use.card.name) || gain <= 0) return -1;
				if (["shunshou", "guohe"].includes(use.card.name) && use.targets[0].countCards("he") <= 1) return -1;
				return 7.5 - get.value(card, player);
			};
		},
	},
	// 谋蒋济【应时】身上没装备时更该用：对手要么再挨一次，要么弃一张
	dcyingshi: {
		chooseTarget(event, player) {
			const use = event.getTrigger();
			event.ai = target => {
				const gain = effect(target, use.card, player);
				if (!isFoe(player, target)) return gain;
				return Math.max(gain, gain > 0 ? effect(target, GUOHE, player) * (player.countCards("e") + 1) : 0);
			};
		},
	},
	// 乐貂蝉【低讴】本体的算式少了一对括号，能用的牌反而不展示
	dcdiou: {
		chooseCard(event, player) {
			const shown = game.getGlobalHistory("everything", evt => evt.name === "showCards").flatMap(evt => evt.cards ?? []);
			const use = event.getTrigger();
			event.ai = card => {
				const name = get.name(card, player);
				const copy = { name, nature: get.nature(card, player), isCard: true };
				const usable = !["equip", "delay"].includes(get.type(copy)) && player.hasUseTarget(copy);
				const value = usable ? player.getUseValue(copy) : 0;
				const draws = !shown.includes(card) || use.card.name === name ? 2 * unit(player) : 0;
				// 展示的牌不会用掉，所以留到最后再打的好牌最适合拿来展示
				return usable && value <= 0 ? draws - 1 : value + draws;
			};
		},
	},
	// 神曹操【归心】先拿哪个区域：算一算拿到的牌值多少
	new_guixin: {
		chooseControl(event, player) {
			event.ai = () => {
				const areas = { 手牌区: "hej", 装备区: "ehj", 判定区: "jhe" };
				const worth = area =>
					game
						.filterPlayer(target => target !== player)
						.reduce((sum, target) => {
							const zone = [...areas[area]].find(position => target.countCards(position));
							if (!zone) return sum;
							const side = isMate(player, target) ? 1 : -1;
							if (zone === "j") return sum + side * 6 + 2;
							const cards = target.getCards(zone);
							const value = zone === "h" ? 5.5 : cards.reduce((total, card) => total + get.value(card, target), 0) / cards.length;
							return sum + value - side * value * 0.9;
						}, 0);
				return Object.keys(areas).sort((a, b) => worth(b) - worth(a))[0];
			};
		},
	},
	// 神许褚【壮魄】“擎”每轮末都会清掉，能拆就拆够
	zhuangpo_effect: {
		chooseNumbers(event, player) {
			const { target } = event;
			event.processAI = () => {
				if (!target || !isFoe(player, target)) return false;
				const most = Math.min(player.countMark("zhengqing"), target.countCards("he"));
				return most > 0 ? [most] : false;
			};
		},
	},
	// 谋钟会【纵恣】留着【精练】、再让【挟术】不限次数，最赚
	dcsbzongzi: {
		chooseControl(event) {
			event.ai = () => (event.controls.includes("选项二") ? "选项二" : event.controls[0]);
		},
	},
	// 谋马谡【心战】猜会不会被响应：杀看对方多半有没有闪，锦囊多半没人无懈
	dcsbxinzhan: {
		chooseControl(event, player) {
			const { card, target } = event.getTrigger();
			event.ai = () => ((card.name === "sha" && dodgeOdds(player, target, card) > 0.5) || (card.name === "juedou" && target.countCards("h") > 2) ? 0 : 1);
		},
	},
	// 神张辽【夺锐】废掉空着的、最不值钱的那一栏，拿对手最强的技能
	drlt_duorui: {
		chooseToDisable(event, player) {
			const cost = slot => {
				const worn = player.getCards("e", card => get.subtypes(card).includes(slot)).reduce((sum, card) => sum + get.value(card, player), 0);
				return worn + { equip5: 0, equip3: 1.5, equip4: 1.2, equip1: 2, equip2: 3 }[slot];
			};
			event.ai = (_, __, list) => [...list].sort((a, b) => cost(a) - cost(b))[0];
		},
		chooseButton(event) {
			event.ai = button => 1 + get.skillRank(button.link, "in");
		},
	},
	// 武陆逊【雄幕】换来的点数 8 不占手牌上限：除了好牌和本来就是 8 的，都换掉
	dcxiongmu: {
		chooseCard(event, player) {
			event.ai = card => (numberOf(card, player) === 8 ? 0 : 7.5 - get.value(card, player));
		},
	},
	// 武皇甫嵩【连捷】选谁自己都能把牌摸满，当然先放掉对手的牌，自己人放最后
	dclianjie: {
		chooseTarget(event, player) {
			const short = player.countCards("h") < player.maxHp;
			event.ai = target => {
				if (isFoe(player, target)) return 2 + effect(target, GUOHE, player);
				if (target === player) return short ? 1 : 0;
				return short && target.countCards("h") > 1 && player.maxHp - player.countCards("h") > 1 ? 0.5 : 0;
			};
		},
	},
	// 神黄忠【裂穹】还能再打中就先封红桃、下一箭直取“天冲”；打不中了就拆牌多的手牌
	new_dclieqiong: {
		chooseButton(event, player) {
			const { target, list = [] } = event;
			event.processAI = () => {
				if (!target || !isFoe(player, target)) return { bool: false };
				const more = player.isPhaseUsing() && handOf(player).some(card => get.is.damageCard(card) && playable(player, card) && player.canUse(card, target) && effect(target, card, player) > 0);
				const wish = list.includes("head") ? "head" : more ? "abdomen" : target.countCards("h") > 2 ? "hand" : "chest";
				return { bool: true, links: [list.includes(wish) ? wish : list[0]] };
			};
		},
	},
	// 谋周瑜【英谋】摸到和对方一样多：先把能打的牌都打了，手里空了再摸才多
	dcsbyingmou: {
		chooseTarget(event, player) {
			const old = event.ai;
			const wait = player.isPhaseUsing() && handOf(player).some(card => get.info(card)?.filterTarget && !get.info(card).toself && playable(player, card));
			event.ai = target => (wait ? 0 : old(target));
		},
	},
	// 谋关羽【威势】要弃半手牌，只有挨得疼的才值得躲
	dcsbweishi: {
		chooseToDiscard(event, player) {
			const old = event.ai;
			const worth = { lebu: 3, bingliang: 2, shunshou: 2 }[event.cardx?.name] ?? 1;
			event.ai = card => (Math.ceil(player.countCards("h") / 2) <= worth ? old(card) : 0);
		},
	},
	// 谋王平【游弈】弃几张回合末就摸回几张，还白赚一张：保命牌留着，别的都换掉
	dcsbyouyi: {
		chooseControl(event, player) {
			const { controls } = event;
			// 失去几点体力那一问照本体的来
			if (!controls.includes("cancel2")) return;
			const { card } = event.getTrigger();
			event.ai = () => {
				if (controls.includes("弃置牌") && handOf(player).some(other => youyiSpare(player, other, card))) return "弃置牌";
				if (controls.includes("失去体力") && player.hp >= 3) return "失去体力";
				return "cancel2";
			};
		},
		chooseToDiscard(event, player) {
			const { card } = event.getTrigger();
			event.ai = other => (youyiSpare(player, other, card) ? 12 - get.value(other, player) : 0);
		},
	},
	// 谋关平【武威】三种类别各选一项，这刀多 1 点伤害；凑不齐就先摸牌，再看要不要多用一次
	dcsbwuwei_effect: {
		chooseButton(event, player) {
			const { left = 0, num2 = 0, chosen = [] } = event;
			const { cards } = event.getTrigger();
			const kinds = new Set(cards.map(card => get.type2(card, player))).size;
			// 这会儿填进去的牌还没离手，算“还能不能再来一次”时要刨掉
			const next = Math.max(0, ...wuweiPlans(player, cards).map(plan => plan.worth));
			let wish = 0;
			if (kinds > 2) wish = [0, 2, 1].find(index => !chosen.includes(index)) ?? 0;
			else if (num2 <= 0 && !left && !chosen.includes(2) && (chosen.includes(0) ? wuweiHit(player, 1) > 0.9 : next > 2)) wish = 2;
			event.ai = button => (button.link === wish ? 2 : 0);
		},
	},
	// 谋荀彧【势谋】本体按“全场一起用”来估牌，其实只指定一两个人；让对手用牌时要挑对我们最有利的
	dcsbshimou: {
		chooseButton(event, player) {
			const { source } = event;
			const drawn = source.hasHistory("gain", evt => evt.getParent().name === "draw" && evt.getParent(2) === event.parent);
			event.ai = button => {
				const card = get.autoViewAs({ name: button.link[2], isCard: true });
				const worth = game
					.filterPlayer(target => lib.filter.targetEnabled2(card, source, target))
					.map(target => get.effect(target, card, source, player))
					.sort((a, b) => b - a);
				return 1000 + worth[0] + (drawn ? Math.max(0, worth[1] ?? 0) : 0);
			};
		},
		chooseTarget(event, player) {
			const { source, cardx } = event;
			// 多出来的那个目标没好处就不加
			event.ai = target => {
				const worth = get.effect(target, cardx, source, player);
				return ui.selected.targets.length ? worth : 1000 + worth;
			};
		},
	},
	// 神郭嘉【慧识】翻出来的一把牌，自己用不完、留不下的就给队友
	reshuishi: {
		chooseTarget(event, player) {
			const { cards } = event.parent;
			const gift = cards.length;
			const worth = target => {
				const size = target.countCards("h") + gift;
				if (target !== player) return gift * (target.hasJudge("lebu") ? 0.6 : 0.85) - Math.max(0, size - target.getHandcardLimit() - 4) * 0.7;
				const now = handOf(player)
					.concat(cards)
					.filter(card => playable(player, card));
				const slashes = now.filter(card => get.name(card, player) === "sha").length;
				const played = now.length - Math.max(0, slashes - player.getCardUsable("sha"));
				return gift * 1.05 - Math.max(0, size - played - player.getHandcardLimit()) * 0.8;
			};
			event.ai = target => (isFoe(player, target) || target.hasSkillTag("nogain") ? -1 : 10 + worth(target));
		},
	},
	// 谋张任【震弓】伤害别分到自己人头上
	dcsbzhengong: {
		chooseTarget(event, player) {
			const { check } = event;
			if (typeof check !== "function") return;
			event.check = (target, targets) => {
				if (!isFoe(player, target)) return -1;
				const given = ui.selected.targets.filter(other => other === target).length;
				return given >= toughness(target) ? 0.01 : check(target, targets);
			};
		},
	},
};

/** 【武威】这一刀砍下去大约值几张牌 */
function wuweiHit(player, damage) {
	const slash = get.autoViewAs({ name: "sha", storage: { dcsbwuwei: true } }, "unsure");
	const worth = foesOf(player)
		.filter(target => player.canUse(slash, target, false, false) && effect(target, slash, player) > 0)
		.map(target => (1 - dodgeOdds(player, target, slash) * 0.9) * (damage * 1.7 + (toughness(target) <= damage ? 1.5 : 0)));
	return Math.max(0, ...worth);
}

/** 【武威】每种颜色的手牌全填进去划不划算：三种类别最赚，光拿两张桃去换一刀就亏了 */
const WUWEI_COST = { tao: 2.2, wuzhong: 2.2, lebu: 1.7, shunshou: 1.5, nanman: 1.4, wanjian: 1.4, wuxie: 1.1, shan: 1, guohe: 1, juedou: 1, bingliang: 1, jiu: 0.9, sha: 0.8 };
function wuweiPlans(player, except = []) {
	const hand = player.getCards("h").filter(card => !except.includes(card));
	const price = card => WUWEI_COST[get.name(card, player)] ?? (get.type(card) === "equip" && !player.hasEmptySlot(get.subtype(card)) ? 0.3 : 0.7);
	// 反正要弃掉的不算本钱
	const spare = new Set([...hand].sort((a, b) => price(a) - price(b)).slice(0, player.needsToDiscard()));
	return groupBy(hand, card => get.color(card)).map(cards => {
		const kinds = new Set(cards.map(card => get.type2(card, player))).size;
		const cost = cards.reduce((sum, card) => sum + (spare.has(card) ? 0.1 : price(card)), 0);
		return { color: get.color(cards[0]), cards, kinds, worth: wuweiHit(player, kinds > 2 ? 2 : 1) + [0, 1, 2, 2.4][Math.min(3, kinds)] - cost };
	});
}

/**
 * 【斩绊】我手牌变成 hand 张以后，别人各自赚亏多少（折成牌）。
 * 比我多的弃到一样多、再摸三张；比我少的摸到一样多、再弃三张；一样多的挨 1 点伤害
 */
function zhanbanWorth(player, hand) {
	return game
		.filterPlayer(target => target !== player)
		.reduce((sum, target) => {
			const side = isMate(player, target) ? 1 : isFoe(player, target) ? -1 : 0;
			const gap = hand - target.countCards("h");
			let net;
			if (!gap) net = -1.9 - (toughness(target) <= 1 ? 2.5 : 0);
			else if (gap < 0) net = 3 + gap * 0.85;
			else net = gap - Math.min(3, hand + target.countCards("e")) * 0.9;
			if (side < 0 && net > 0 && target.group === "qun" && player.hasSkill("dcsbtiancheng")) return sum;
			return sum + side * net;
		}, 0);
}

/** 【斩绊】弃几张最划算：返回 [张数, 值多少] */
function zhanbanDiscard(player) {
	const cards = player.getDiscardableCards(player, "he").sort((a, b) => get.unuseful(b) - get.unuseful(a));
	let best = null;
	for (let count = 1; count <= Math.min(3, cards.length); count++) {
		const thrown = cards.slice(0, count);
		const cost = thrown.reduce((sum, card) => sum + Math.max(0.2, Math.min(1.6, get.value(card, player) / 6)), 0);
		const worth = zhanbanWorth(player, player.countCards("h") - thrown.filter(card => get.position(card) === "h").length) - cost;
		if (!best || worth > best[1]) best = [count, worth];
	}
	return best;
}

/** 【游弈】这张牌这会儿用不上，可以先换掉 */
function youyiSpare(player, card, use) {
	const name = get.name(card, player);
	if (get.position(card) !== "h" || ["shan", "tao", "wuxie"].includes(name)) return false;
	return !(name === "sha" && get.tag(use, "respondSha")) && !(name === "jiu" && player.hp <= 2);
}

/** 【烈骧】对这名对手、摸这么多张值多少 */
function liexiang(player, target, hand, draw) {
	const other = target.countCards("h");
	const base = Math.max(0.1, hurt(player, target) / 4);
	if (hand > other) return base + 2;
	if (hand === other) return base + 2.5 + draw * 1.3;
	return Math.max(0.01, base - draw * 2.5);
}

/** 这次问话是哪个技能引出来的 */
const askedBy = event => ASKS[event.parent?.name?.replace(/_(cost|backup)$/, "")];

/** ---------- 技能自带的判断 ---------- */

/** 换掉 lib.skill 里的一个判断函数；路径写成“技能.ai.order” */
function teach(path, make) {
	const keys = path.split(".");
	const last = keys.pop();
	const owner = keys.reduce((node, key) => node?.[key], lib.skill);
	if (!owner || !(last in owner)) return;
	const old = owner[last];
	const asOld = function (...args) {
		return typeof old === "function" ? old.apply(this, args) : old;
	};
	const fresh = make(asOld);
	owner[last] = function (...args) {
		const player = args.find(arg => get.itemtype(arg) === "player") ?? _status.event?.player;
		if (!smart(player)) return asOld.apply(this, args);
		try {
			return fresh.call(this, player, ...args);
		} catch (error) {
			report("人机头脑", error, { skill: path, quiet: true });
			return asOld.apply(this, args);
		}
	};
}

/** 本体没写打法、电脑从来不会发动的主动技能，在这里补上。老打法的角色照旧不发动 */
function learn(skill, { order, worth }) {
	const info = lib.skill[skill];
	if (!info || info.ai?.result) return;
	info.ai = {
		...info.ai,
		order: (item, player = _status.event.player) => (smart(player) ? order(player) : -1),
		result: { player: player => (smart(player) ? worth(player) : 0) },
	};
}

/** 转换技开局先要哪一面：true 是阴面。本体扔硬币 */
const FIRST_SIDE = {
	dcsbjuemou: true, // 谋姜维：先让对手打对手，再自伤摸牌
	dcsbmengmou: true, // 谋鲁肃：头一回合就能让对手掉两三点体力
	dcsbquanmou: true, // 谋司马懿：先“阴”后“阳”，每回合都能溅射一次
	dcsbyingmou: false, // 谋周瑜：先摸牌
	dcsbshimou: false, // 谋荀彧：打空手牌再补满
	dcsbjunmou: false, // 谋陆逊：先出火杀摸牌
	xianmou: false, // 谋郭嘉：先拿牌
};

function teachSkills() {
	for (const [skill, side] of Object.entries(FIRST_SIDE)) teach(`${skill}_change.check`, () => player => !!player.storage[skill] !== side);
	// 谋司马懿【权谋】“阴”面先用在好打的人身上，打完、溅射完了再用“阳”面多拿一张牌
	teach("dcsbquanmou.ai.order", () => player => (player.storage.dcsbquanmou ? 9 : player.getStorage("dcsbquanmou_true").length ? 1.2 : 5));
	teach("dcsbquanmou.ai.result.target", asOld => (player, _, target) => {
		if (!isFoe(player, target)) return asOld(player, target);
		const hand = target.countCards("h");
		return player.storage.dcsbquanmou ? -(1 + 1.5 / (1 + hand)) : -(0.4 + hand * 0.03);
	});
	// 十周年神曹丕【殷鸷】对同一个人用得越多摸得越多，认准一个
	teach("dcyinzhi.ai.result.target", () => (player, _, target) => {
		const count = player.getStorage("dcyinzhi", {})[target.playerid] ?? 0;
		return -(2 + count + Math.min(4, target.countCards("h")) * 0.1);
	});
	// 谋贾诩【肃身】趁手牌多、体力满的时候记下来；【入世】等手牌打空了再变回去，等于白摸一手牌
	learn("dcsbsushen", {
		order: () => 9.5,
		worth: player => (player.countCards("h") >= 5 && player.hp >= Math.min(3, player.maxHp) ? 1 : 0),
	});
	learn("dcsbrushi", {
		order: () => 0.2,
		worth(player) {
			const [, hand = 0, hp = 0] = player.storage.dcsbsushen_reload ?? [];
			const draws = hand - player.countCards("h");
			const heals = hp - player.hp;
			return heals >= 0 && draws + heals * 1.5 >= 3.5 ? 1 : 0;
		},
	});
	// 武陆抗【砥贤】本体随便报个数；报 K 能把所有 K 都拿来，牌堆最小点数够大时直接摸那么多张
	teach("dcdixian.chooseButton.check", () => () => {
		const least = get.number(lib.skill.dcshenduan.getExtreCard("min")[0], false);
		return get.strNumber(least >= 9 ? least : 13);
	});
	// 威刘备【烈骧】摸几张
	teach("dcliexiang.chooseButton.check", () => player => {
		const hand = player.countCards("h");
		let best = { score: -Infinity, count: 5 };
		for (let count = 1; count <= 5; count++) {
			const score = count * 1.2 + Math.max(...foesOf(player).map(target => liexiang(player, target, hand + count, count)));
			if (score > best.score) best = { score, count };
		}
		return best.count - 1;
	});
	// 摸完牌、多一次出杀次数，再去出杀；放到出杀后面多出来的杀就白白弃掉
	teach("dcliexiang.ai.order", () => player => get.order({ name: "sha" }, player) + 0.4);
	// 神张飞【神裁】“死”要堆在同一个人身上才要命；本体专挑血多牌多的，每次都换人
	teach("shencai.ai.result.target", asOld => (player, _, target) => {
		if (!isFoe(player, target)) return asOld(player, target);
		const dead = target.countMark("shencai_death");
		const close = dead >= game.countPlayer() - 1 ? 3 : 0;
		return -(1 + dead * 0.8 + close + (target.countCards("hej") ? 0.5 : 0) + 1.5 / Math.max(1, toughness(target)));
	});
	// 威曹丕【典论】挑一串点数等差的牌，换得越多越好
	teach("dcdianlun.check", () => (player, card) => {
		const each = player.hasSkill("dcdianlun_double") ? 2 : 1;
		const plan = bestPlan(player, "dcdianlun", () => longestRun(player, each * 6));
		return plan.includes(card) ? 1 : 0;
	});
	// 谋张任【震弓】限定技，攒够了或者能带走人再用
	const volley = player =>
		bestPlan(player, "dcsbzhengong", () => {
			const groups = groupBy(player.getCards("he"), card => get.name(card, player));
			const worth = cards => cards.reduce((sum, card) => sum + 9 - get.value(card, player), 0);
			return groups.map(cards => cards.filter(card => get.value(card, player) < 9)).sort((a, b) => worth(b) - worth(a))[0] ?? [];
		});
	teach("dcsbzhengong.check", () => (player, card) => (volley(player).includes(card) ? 1 : 0));
	teach("dcsbzhengong.ai.result.player", () => player => {
		const { length } = volley(player);
		if (!length || !foesOf(player).length) return 0;
		return length > 1 || player.hp <= 1 || foesOf(player).some(target => toughness(target) <= length) ? 1 : 0;
	});
	// 神马超【狩骊】拿谁的马：拿对手的能封他的技能、让他多受 1 点伤害
	teach("shouli.ai.result.player", () => (player, _, target) => {
		if (_status.event.type !== "phase") return isFoe(player, target) ? 6 : target === player ? 1 : 2;
		if (!player.hasValueTarget({ name: "sha" })) return 0;
		if (!isFoe(player, target)) return 1;
		return 6 + 6 / Math.max(1, toughness(target));
	});
	// 谋诸葛瑾【讨州】对手舍不得给牌，数字报大一点
	teach("dcsbtaozhou.chooseButton.check", asOld => player => (foesOf(player).length ? (Math.random() < 0.65 ? 2 : 1) : asOld()));
	// 威马超【众讨】先把自己判定区的牌拿走，再拿对手的装备；别把自己的装备拿回手里
	teach("dczhongtao.chooseButton.check", () => (player, button) => {
		const suit = button.link[2].slice(6);
		const has = (target, zone) => target.countCards(zone, card => get.suit(card) === suit);
		if (has(player, "j")) return 9;
		if (has(player, "e")) return 0.5;
		return 2 + (foesOf(player).some(target => has(target, "e")) ? 2 : 0) + { heart: 1, spade: 0.8, club: 0.7, diamond: 0.3 }[suit] + Math.random();
	});
	// 谋司马师【沉略】限定技，十几张不能响应的牌：有人残血、自己快撑不住或过了头一轮就用，要赶在出杀前面
	teach("dcchenlve.ai.order", () => player => get.order({ name: "sha" }, player) + 0.3);
	teach("dcchenlve.ai.result.player", () => player => {
		const close = foesOf(player).some(target => toughness(target) <= 3);
		return player.hp <= 2 || close || game.roundNumber > 1 ? 13 : 0;
	});
	// 十周年神孙权【筹汐】多余的杀闪拿去当“溟”里的好牌用；本体只舍得垫最没用的牌
	teach("dcchouxi.chooseButton.backup", asOld => (player, links, user) => {
		const info = asOld(links, user);
		info.check = card => 6.5 - get.value(card, player);
		return info;
	});
	// 神赵云【龙魂】两张方块一起当火杀，多打 1 点伤害；本体永远只垫一张
	teach("relonghun.check", asOld => (player, card) => {
		const [first] = ui.selected.cards;
		if (!first) return asOld(card);
		if (ui.selected.cards.length > 1 || _status.event.type !== "phase" || get.suit(first, player) !== "diamond") return 0;
		const slash = get.autoViewAs({ name: "sha", nature: "fire", isCard: true }, "unsure");
		const easy = foesOf(player).some(target => player.canUse(slash, target) && effect(target, slash, player) > 0 && dodgeOdds(player, target, slash) < 0.6);
		return easy ? 5.5 - get.value(card, player) : 0;
	});
	// 威吕布【霸关】够打倒就行，别把整手牌都填进去
	teach("dcbaguan_backup.ai1", asOld => (player, card) => {
		const need = Math.max(1, ...foesOf(player).map(toughness));
		return ui.selected.cards.length >= need ? 0 : asOld(card);
	});
	// 乐貂蝉【檀板】“檀板”牌是用来带动别的牌的，越多越好；本体正好判反了
	teach("dctanban.check", () => player => {
		const marked = player.countCards("h", card => card.hasGaintag("dctanban") && player.hasUseTarget(card));
		const spare = player.countCards("h", card => !card.hasGaintag("dctanban") && player.hasUseTarget(card));
		return spare > marked;
	});
	// 谋刘协【斩绊】本体的账算反了：自己扔三张好牌，替对手换一手新牌
	teach("dcsbzhanban.checkDiscard", () => player => zhanbanDiscard(player));
	teach("dcsbzhanban.chooseButton.check", () => (player, button) => {
		const count = button.link;
		if (count < 0) return Math.max(0, zhanbanDiscard(player)?.[1] ?? 0);
		return Math.max(0.01, count * 0.95 + zhanbanWorth(player, player.countCards("h") + count));
	});
	// 手里的牌先打出去再摸，摸到的才留得住
	teach("dcsbzhanban.ai.order", () => () => 2.5);
	// 谋荀彧【势谋】阳面补的是手牌最少的人：先把手里能用的牌打了，补给自己的就多
	teach("dcsbshimou.ai.order", asOld => player => (player.storage.dcsbshimou ? asOld() : 1.5));
	// 谋关平【武威】本体只要有牌就全填进去，连两张桃也不留
	const bestWuwei = player => wuweiPlans(player).sort((a, b) => b.worth - a.worth)[0];
	teach("dcsbwuwei.chooseButton.check", () => (player, button) => wuweiPlans(player).find(plan => plan.color === button.link)?.worth ?? 0);
	teach("dcsbwuwei.ai.result.player", () => player => ((bestWuwei(player)?.worth ?? 0) > 0 ? 1 : 0));
	// 三种类别凑齐了就先打，别把装备、锦囊先用散了
	teach("dcsbwuwei.ai.order", asOld => (player, item) => {
		const plan = bestWuwei(player);
		return plan?.kinds > 2 && plan.worth > 1 && !plan.cards.some(card => get.name(card, player) === "wuzhong") ? 11 : asOld(item, player);
	});
	// 神司马懿【忍戒】本体为了弃牌攒“忍”，连装备带杀一张都不出；一回合攒不到两个就不值得憋着
	teach("renjie2.mod.aiOrder", asOld => (player, _, card, order) => {
		const played = asOld(player, card, order);
		return played === 0 && player.needsToDiscard() < 2 ? order : played;
	});
	// 丈八蛇矛：两张桃换一刀不划算，无中生有更不能垫
	teach("zhangba_skill.check", asOld => (player, card) => (_status.event.type === "phase" && ["tao", "wuzhong"].includes(get.name(card, player)) ? 0 : asOld(card)));
}

/** 本体怕对手“挨打能赚”，于是满血的神司马懿、界钟会和两名神关羽谁都不去打。真人照打：赚得再多，血是真掉 */
function teachCourage() {
	const bold = (skill, how) =>
		teach(`${skill}.ai.effect.target`, asOld => (player, card, _, target) => {
			if (!get.tag(card, "damage") || !isFoe(player, target) || player.hasSkillTag("jueqing", false, target)) return asOld(card, player, target);
			return how(player, target);
		});
	bold("renjie", () => 0.8);
	bold("xinquanji", () => 0.7);
	// 【武魂】只在补最后一刀的时候想一想谁会被带走
	const wuhun = mark => (player, target) => {
		if (toughness(target) > 1) return 0.9;
		const most = Math.max(...game.filterPlayer(other => other !== target).map(other => other.countMark(mark)));
		const taken = game.filterPlayer(other => other !== target && most > 0 && other.countMark(mark) === most);
		return taken.length && taken.every(other => !isFoe(player, other)) ? [1, 0, 1, -2] : 1;
	};
	bold("new_wuhun", wuhun("new_wuhun"));
	bold("dcwuhun", wuhun("dcwuhun"));
}

/** 点数等差的一串牌里，换掉最赚的那一串。worth：弃一张能换回的价值 */
function longestRun(player, worth) {
	const cards = player.getCards("h").filter(card => lib.filter.cardDiscardable(card, player, "dcdianlun") && get.value(card, player) < worth + 1);
	const score = list => list.reduce((sum, card) => sum + worth - get.value(card, player), 0);
	const sorted = cards.map(card => ({ card, number: numberOf(card, player), gain: worth - get.value(card, player) })).sort((a, b) => a.number - b.number || b.gain - a.gain);
	let best = [];
	const keep = list => {
		if (score(list) > score(best)) best = list;
	};
	// 同一个点数的全要
	for (const group of groupBy(sorted, item => item.number)) keep(group.filter(item => item.gain > 0).map(item => item.card));
	for (let i = 0; i < sorted.length; i++) {
		keep([sorted[i].card]);
		for (let j = i + 1; j < sorted.length; j++) {
			const gap = sorted[j].number - sorted[i].number;
			if (!gap) continue;
			const run = [sorted[i].card, sorted[j].card];
			keep([...run]);
			for (let next = sorted[j].number + gap; ; next += gap) {
				const found = sorted.find(item => item.number === next);
				if (!found) break;
				run.push(found.card);
				keep([...run]);
			}
		}
	}
	return best;
}

/** 新答案不在选项里就照本体的来：同一个技能里同样的问法可能问两次，别把这一问的答案用到另一问上 */
function onlyListed(event, old) {
	const { ai: fresh, controls } = event;
	if (fresh === old || typeof old !== "function" || !Array.isArray(controls)) return;
	event.ai = function (...args) {
		const answer = fresh.apply(this, args);
		return answer in controls || controls.includes(answer) ? answer : old.apply(this, args);
	};
}

export function setupHeroes() {
	teachSkills();
	teachCourage();
	beforeAsk((event, player) => {
		const fix = askedBy(event)?.[event.name];
		if (!fix) return;
		const old = event.ai;
		fix(event, player);
		if (event.name === "chooseControl") onlyListed(event, old);
	});
}
