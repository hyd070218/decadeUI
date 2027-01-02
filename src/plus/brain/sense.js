/**
 * @fileoverview 人机头脑 - 眼力：看一眼牌桌能知道的事（谁是对手、这张杀多半能不能打中、一刀能不能带走）
 * @description 只用明面上的信息：手牌张数、装备、技能、已经亮出来的牌，不偷看别人的手牌。
 */
import { game, get } from "noname";

/** 这名角色用不用新打法。擂台上让新旧两种打法对打时，给角色挂 _plusDull 就是老打法 */
export const smart = player => !!player && !player._plusDull;

export const isFoe = (player, target) => get.attitude(player, target) < 0;
export const isMate = (player, target) => player !== target && get.attitude(player, target) > 0;
export const foesOf = player => game.filterPlayer(target => isFoe(player, target));

/** 还能扛几点伤害 */
export const toughness = target => target.hp + (target.hujia ?? 0);

const aim = (target, card) => ({ target, card });

/** 这张杀被闪掉的可能，0～1 */
export function dodgeOdds(player, target, card) {
	if (player.hasSkillTag("directHit_ai", true, aim(target, card), true)) return 0;
	return Math.max(0, Math.min(1, target.mayHaveShan(player, "use", true, "odds")));
}

/** 伤害加成会不会被挡掉（白银狮子之类） */
export const capsDamage = (player, target, card) => target.hasSkillTag("filterDamage", null, { player, card, jiu: true });
