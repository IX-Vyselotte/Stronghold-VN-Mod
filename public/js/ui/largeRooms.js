// ui/largeRooms.js — (fork) Grand Alliance (大同盟, shared/largeRoom.js, DESIGN §91): the parts shared by the room-create
// screen and the waiting room — the password prompt of a private room, PrivacyFields (the 公开 / 私密 choice with its
// 4-letter password) and the One for All (一策同心) StrategySwitch / tag. A room is joined by its key.

import { ROOM_PASSWORD_RE } from '../../../shared/largeRoom.js';
import { html, Icon, promptDialog } from './components.js';
import { t, N_ } from '../../../shared/i18n.js';

/**
 * (fork) A Grand Alliance's access: 公开 (en "Public") or 私密 (en "Private", the server's `locked`), and a private room's
 * 4-letter password. Controlled: `onPw` gets the letters in upper case. msgids — 房间权限 en: "Room access"; 密码 en:
 * "Password"; 4 个字母。设为私密后，加入房间（包括邀请链接）需要输入密码。 en: "4 letters. Once private, joining the room
 * (invite links too) needs the password."
 * @param {{ priv: boolean, pw: string, onPriv: (on: boolean) => void, onPw: (pw: string) => void, onEnter?: (() => void) | null,
 *   focus?: boolean }} p
 */
export function PrivacyFields({ priv, pw, onPriv, onPw, onEnter = null, focus = false }) {
  const clean = (v) => v.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4);
  const opt = (on, icon, label, id) => html`<button type="button" role="radio" aria-checked=${priv === on ? 'true' : 'false'}
      class=${`privacy__opt${priv === on ? ' is-on' : ''}`} data-testid=${id} onClick=${() => onPriv(on)}><${Icon} name=${icon} />${label}</button>`;
  return html`<div class="privacy">
    <div class="privacy__seg" role="radiogroup" aria-label=${t('房间权限')}>
      ${opt(false, 'users', t('公开'), 'privacy-public')}${opt(true, 'lock', t('私密'), 'privacy-private')}
    </div>
    ${priv ? html`<label class="privacy__pw"><span>${t('密码')}</span>
        <input class="num" data-testid="privacy-password" value=${pw} maxLength=${4} placeholder="ABCD" autoComplete="off" spellCheck=${false}
          ref=${(el) => { if (focus && el && !el.dataset.f) { el.dataset.f = '1'; setTimeout(() => el.focus(), 40); } }}
          onInput=${(e) => onPw(clean(e.currentTarget.value))} onKeyDown=${(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }} /></label>
      <small class="privacy__hint">${t('4 个字母。设为私密后，加入房间（包括邀请链接）需要输入密码。')}</small>`
      : html`<small class="privacy__hint" data-testid="privacy-reroll-hint">${t('公开的大同盟不能重刷本局：重刷留给好友私下游玩或单人游戏。' /* en: "Public Grand Alliances have no stage setup reroll. It is for friends playing privately, or solo." */)}</small>`}
  </div>`;
}

/** The One for All rule in one line: the switch's tooltip. */
// en: "One for All: every Doctor votes for a strategy at once, in secret, and the most-voted one goes to everyone."
const ONE_FOR_ALL_RULE = N_('一策同心：所有博士同时秘密投票选择策略，得票最多的策略由全体使用。');

/** The ONE FOR ALL tag beside a One for All room's 大同盟 title. */
export function OneForAllTag({ class: cls = '' }) {
  // 一策同心 en: "One for All"
  return html`<span class=${`ofa-tag${cls ? ` ${cls}` : ''}`} data-testid="one-for-all-tag" title=${t(ONE_FOR_ALL_RULE)}>${t('一策同心')}</span>`;
}

/**
 * (fork) A Grand Alliance's strategy mode, 策略：自由选择 | 一策同心 (en "Strategy: Free pick | One for All"): the create
 * screen (PrivacyFields' neighbour) and the room bar (screens/room.js, room.setOneForAll). `editable` false: a read-only
 * label of the current one (everyone but the host). msgid 自由选择 en: "Free pick".
 * @param {{ on: boolean, onPick?: (on: boolean) => void, editable?: boolean, busy?: boolean, class?: string }} p
 */
export function StrategySwitch({ on, onPick = null, editable = true, busy = false, class: cls = '' }) {
  const box = `ofa-switch${on ? ' is-ofa' : ''}${editable ? '' : ' ofa-switch--ro'}${cls ? ` ${cls}` : ''}`;
  if (!editable) {
    return html`<div class=${box} data-testid="strategy-switch" title=${t(ONE_FOR_ALL_RULE)}>
      <span class="ofa-switch__k">${t('策略')}</span><b>${on ? t('一策同心') : t('自由选择')}</b>
    </div>`;
  }
  const opt = (v, label, id) => html`<button type="button" role="radio" aria-checked=${on === v ? 'true' : 'false'} data-testid=${id}
      class=${`ofa-switch__opt${on === v ? ' is-on' : ''}`} disabled=${!!busy} onClick=${() => { if (!busy && on !== v) onPick?.(v); }}>${label}</button>`;
  return html`<div class=${box} data-testid="strategy-switch" title=${t(ONE_FOR_ALL_RULE)}>
    <span class="ofa-switch__k">${t('策略')}</span>
    <div class="ofa-switch__seg" role="radiogroup" aria-label=${t('策略')}>
      ${opt(false, t('自由选择'), 'strategy-free')}${opt(true, t('一策同心'), 'strategy-one-for-all')}
    </div>
  </div>`;
}

/**
 * Ask for a locked room's password: its 4 letters in upper case, or null when the player cancels.
 * @param {string} code @param {boolean} [retry] the last one was wrong
 */
export function askRoomPassword(code, retry = false) {
  return promptDialog({
    title: t('私密房间'), // en: "Private Room"
    micro: 'LOCKED',
    text: t('房间 {code} 为私密房间。请向房主索取 4 个字母的密码。', { code }), // en: "Room {code} is private. Ask the host for its 4-letter password."
    error: retry ? t('密码不正确，请重试') : '', // en: "Wrong password, try again"
    placeholder: 'ABCD', maxLength: 4, pattern: ROOM_PASSWORD_RE, transform: (v) => v.replace(/[^A-Za-z]/g, '').toUpperCase(),
    okText: t('加入'),
  });
}
