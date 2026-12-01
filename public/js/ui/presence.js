// The number of Doctors connected to this server (sys.online, server/presence.js). This is the local LAN/WebSocket
// connection count: it says how many people are here, not where they came from.

import { html, Icon } from './components.js';
import { createStore, useStore } from '../store.js';
import { net } from '../net.js';
import { t } from '../../../shared/i18n.js';

/** { online: number | null } */
export const presence = createStore({ online: null });

export function installPresence() {
  net.on('sys.online', (msg) => {
    if (Number.isFinite(msg.online)) presence.set({ online: msg.online });
  });
  // A stale count is worse than none once the socket is gone. A new socket gets the counts again; a repeated
  // hello on the same socket keeps them.
  net.on('status', (snap) => {
    if (['idle', 'connecting', 'reconnecting', 'closed'].includes(snap.status)) presence.set({ online: null });
  });
}

export function OnlinePill({ class: cls }) {
  const online = useStore((s) => s.online, Object.is, presence);
  if (online == null) return null;
  const label = t('在线博士 {n}', { n: online }); // en: "{n} Doctors online"
  return html`<span class=${`ping ping--low online-pill${cls ? ` ${cls}` : ''}`} title=${label}
      tabIndex="0" aria-label=${label} data-testid="online-pill">
    <${Icon} name="users" class="ping__icon" />
    <span class="ping__value">${online}</span><span class="ping__unit">${t('在线')}</span>
  </span>`;
}
