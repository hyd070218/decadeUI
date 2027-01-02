/**
 * @fileoverview 人机头脑 - 开问之前：本体要电脑“选谁、选哪张、选哪项”时，先到这里过一遍
 * @description 事件刚开始、还没动手选的那一刻，把它带着的判断换成更好的。换不成就用原来的。
 */
import { lib } from "noname";
import { report } from "../guard/faults.js";
import { smart } from "./sense.js";

const listeners = [];

/** @param {(event: object, player: object) => void} handler - 每次开问叫一次 */
export const beforeAsk = handler => listeners.push(handler);

export function setupAsks() {
	lib.announce.subscribe("Noname.Game.Event.Changed", ([event]) => {
		if (!event || event._plusAsked || !/^choose|PlayerCard$/.test(event.name ?? "") || !smart(event.player)) return;
		event._plusAsked = true;
		for (const handler of listeners) {
			try {
				handler(event, event.player);
			} catch (error) {
				report("人机头脑", error, { skill: `${event.parent?.name}/${event.name}`, quiet: true });
			}
		}
	});
}
