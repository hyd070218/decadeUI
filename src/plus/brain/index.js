/**
 * @fileoverview 人机头脑：让电脑和托管打得更强、更像真人
 */
import { setupAsks } from "./asks.js";
import { setupCards } from "./cards.js";
import { setupHeroes } from "./heroes.js";
import { setupKeep } from "./keep.js";
import { setupManner } from "./manner.js";
import { setupPlay } from "./play.js";
import { setupReply } from "./reply.js";

let installed = false;

export function setupBrain() {
	if (installed) return;
	installed = true;
	setupAsks();
	setupCards();
	setupPlay();
	setupHeroes();
	setupReply();
	setupKeep();
	setupManner();
}
