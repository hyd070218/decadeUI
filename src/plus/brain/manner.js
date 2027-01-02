/**
 * @fileoverview 人机头脑 - 出手的样子：快慢有变化，偶尔跟你搭一句话
 * @description
 * 真人不会每张牌都隔一样的时间：刚轮到自己先看看牌，后面顺手的接着出，偶尔停下来多想一会儿。
 * 说话只在几个真人也会开口的时候：队友救了自己、自己拿下人头、挨了重刀、想和你一起打同一个人。
 * 每名角色一局最多三句，隔得也开；你自己的托管不说话、不磨蹭。
 */
import { lib, game, get, _status } from "noname";
import { isFast } from "../speed.js";
import { foesOf, isMate, smart } from "./sense.js";
import { prey } from "./play.js";

const between = (low, high) => low + Math.random() * (high - low);
/** 是不是电脑在打（自己托管不算） */
const isBot = player => player !== game.me && smart(player) && !player.isOnline?.();

/** ---------- 出手快慢 ---------- */

/** 这一步想多久，单位毫秒（标准速度） */
function thinkTime(player, event) {
	const first = !event.getParent("phaseUse")?._plusOpened;
	const choices = player.countCards("hs");
	if (!choices) return 0;
	if (first) return between(350, 750);
	if (choices > 3 && Math.random() < 0.1) return between(600, 1100);
	return between(0, 320);
}

/** ---------- 说话 ---------- */

const LINES = {
	thanks: ["多谢相救！", "好险，多谢！", "这条命是你给的。"],
	kill: ["拿下一个。", "先倒一个。", "这一刀刚好。"],
	hurt: ["好狠的一刀！", "这下疼了……", "你给我等着。"],
	plan: ["先打%！", "一起打%。", "%快倒了。"],
};
const MOST_LINES = 3;
/** 全场两句话之间至少隔这么久，免得七嘴八舌 */
const SPEECH_GAP = 9000;
let spokeAt = -Infinity;

/** 说一句 */
function speak(player, kind, name = "") {
	const said = (player._plusSaid ??= 0);
	const now = performance.now();
	if (said >= MOST_LINES || isFast() || now - spokeAt < SPEECH_GAP || !player.isIn()) return;
	spokeAt = now;
	player._plusSaid = said + 1;
	player.say(LINES[kind][Math.floor(Math.random() * LINES[kind].length)].replaceAll("%", name));
}

/** 是谁把我从濒死里救回来的 */
function saviour(event, player) {
	const uses = game.getGlobalHistory("useCard", evt => evt.player !== player && evt.targets?.includes(player) && ["tao", "jiu"].includes(evt.card?.name) && evt.getParent("dying") === event);
	return uses.at(-1)?.player;
}

/** 是不是明着的自己人。身份局里没亮明身份时不喊“一起打”，免得把身份说漏了 */
const isOpenMate = player => isMate(player, game.me) && (get.mode() !== "identity" || (player.identityShown && game.me.identityShown));

const quietly = { charlotte: true, silent: true, forced: true, popup: false, firstDo: true };

const MANNERS = {
	_plus_pace: {
		...quietly,
		trigger: { player: "chooseToUseBegin" },
		filter: (event, player) => event.type === "phase" && isBot(player) && !isFast() && game.me.isIn(),
		async content(event, trigger, player) {
			const wait = thinkTime(player, trigger);
			const phase = trigger.getParent("phaseUse");
			if (phase) phase._plusOpened = true;
			if (wait > 40) await game.delay(0, get.delayx(wait, wait));
		},
	},
	_plus_thanks: {
		...quietly,
		trigger: { player: "dyingAfter" },
		filter: (event, player) => isBot(player) && player.isIn() && player.hp > 0,
		async content(event, trigger, player) {
			const from = saviour(trigger, player);
			if (!from) return;
			speak(player, "thanks");
			if (from === game.me) player.throwEmotion(from, "flower");
		},
	},
	_plus_triumph: {
		...quietly,
		trigger: { source: "dieAfter" },
		filter: (event, player) => isBot(player) && player.isIn() && Math.random() < 0.4,
		async content(event, trigger, player) {
			speak(player, "kill");
		},
	},
	_plus_ouch: {
		...quietly,
		trigger: { player: "damageEnd" },
		filter: (event, player) => event.num >= 2 && event.source && isBot(player) && player.isIn() && player.hp > 0 && Math.random() < 0.3,
		async content(event, trigger, player) {
			speak(player, "hurt");
		},
	},
	_plus_plan: {
		...quietly,
		trigger: { player: "phaseUseBegin" },
		filter: (event, player) => isBot(player) && isOpenMate(player) && game.me.isIn() && foesOf(player).length > 1 && Math.random() < 0.45,
		async content(event, trigger, player) {
			const target = prey(player);
			if (!target || _status.plusCalled === target) return;
			_status.plusCalled = target;
			speak(player, "plan", get.translation(target.name));
		},
	},
};

export function setupManner() {
	if (_status.connectMode) return;
	for (const [name, skill] of Object.entries(MANNERS)) {
		lib.skill[name] = skill;
		game.addGlobalSkill(name);
	}
}
