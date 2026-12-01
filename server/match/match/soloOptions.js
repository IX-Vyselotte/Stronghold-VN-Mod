// server/match/match/soloOptions.js — (fork) live changes to a solo room's convenience options.
// Installed on Match.prototype by server/match/Match.js. The lobby has already validated the
// g.soloOptions shape; this is the authoritative check (solo only, host / only human, while the match is running).
// No purchase is refunded and no deployed piece is recalled: only future actions read the new flags.
// [ASSUMED] maintainer-requested single-player aid, not an official rule; user OK 2026-11-24.

import { ERR, PHASE } from '../../../shared/constants.js';
import { OK, fail } from './common.js';

export class MatchSoloOptions {
  /**
   * @param {import('../../PlayerState.js').PlayerState} ps
   * @param {{ t: string, soloInfiniteFunds?: boolean, soloUnlimitedDeploy?: boolean }} msg
   */
  setSoloOptions(ps, msg) {
    if (!this.isSolo || !ps || ps.isBot || ps.left || !ps.soloCheats) return fail(ERR.WRONG_PHASE, 'not a solo match');
    if (this.ended || this.phase === PHASE.RESULT) return fail(ERR.WRONG_PHASE, 'match ended');
    const humans = [...this.players.values()].filter((p) => !p.isBot && !p.left);
    const host = ps.playerId === this.hostId || (humans.length === 1 && humans[0] === ps);
    if (!host) return fail(ERR.NOT_HOST);

    const cheats = ps.soloCheats;
    if (typeof msg.soloInfiniteFunds === 'boolean') cheats.infiniteFunds = msg.soloInfiniteFunds;
    if (typeof msg.soloUnlimitedDeploy === 'boolean') cheats.unlimitedDeploy = msg.soloUnlimitedDeploy;
    ps.recompute();
    this.markPublic();
    return OK;
  }
}
