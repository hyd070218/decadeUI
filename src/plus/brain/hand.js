/**
 * @fileoverview 人机头脑 - 翻手牌：除了这张还有哪些、哪些现在用得出去
 * @description 同一次思考里会反复问，记一下免得手牌一多就慢。
 */
import { lib, get, _status } from "noname";

let notes = { event: null, size: -1, playable: new Map() };

function pad(player) {
	const event = _status.event;
	const size = player.countCards("hs");
	if (notes.event !== event || notes.player !== player || notes.size !== size) notes = { event, player, size, playable: new Map() };
	return notes;
}

/** 手里除了这张（或它用到的那几张）以外的牌 */
export const handOf = (player, card) => player.getCards("h").filter(other => other !== card && !card?.cards?.includes(other));

/** 这张牌现在用得出去、而且用了有好处 */
export function playable(player, card) {
	const book = pad(player).playable;
	if (!book.has(card)) {
		book.set(card, false);
		book.set(card, lib.filter.cardEnabled(card, player) && !!player.hasValueTarget(card));
	}
	return book.get(card);
}

/** 点数，没有点数算 0 */
export function numberOf(card, player) {
	const number = get.number(card, player);
	return typeof number === "number" ? number : 0;
}
