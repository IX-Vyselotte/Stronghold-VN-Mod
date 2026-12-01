// ui/updateNews.js — the lobby's update announcement (shown until closed; one per release). (fork) The server can replace
// the announcement without a release: the live news (sys.news, server/news.js, scripts/news.mjs) in the page's language,
// else its English, else the one built in below.

import { useState } from '../../vendor/hooks.module.js';
import { html, Button, Icon } from './components.js';
import { loadPref, savePref, useStore } from '../store.js';
import { t, N_, getLang, langChain } from '../../../shared/i18n.js';
import { newsEntry } from '../../../shared/news.js';
import { RichText } from './gameComponents.js';

/** The built-in announcement's id. Closing a banner remembers its id (`news.<id>`), so a new id shows again to everyone
 * who closed the earlier one ('news.0.3.4-1'); the live news names its own id. */
export const UPDATE_NEWS_ID = '0.3.4-2';
export const UPDATE_NEWS_PREF = `news.${UPDATE_NEWS_ID}`;

/** The 0.3.4-2 announcement's emphasized lines (user wording and colours, 2026-11-12), shown above the points in the
 * highlight style (msgids with the game's colour tags, ui/richText.js; sp.* are the fork's). */
const UPDATE_HIGHLIGHTS = [
  N_('离开的博士将<@sp.blood>永久退出</>，下一回合不再等待他们（断线不算离开）'), // en: "A Doctor who leaves is <@sp.blood>out for good</>, and the next round no longer waits for them (disconnecting is fine)"
  N_('<@sp.leaf>冻河</>、<@sp.leaf>国度</>与<@sp.leaf>塔露拉</>加入自选编队，特效还原原作'), // en: "<@sp.leaf>Toska</>, <@sp.leaf>Territoriya</> and <@sp.leaf>Talulah</> join the Custom Squad, with original effects"
  N_('全新干员调配'), // en: "New Operator Loadout"
  N_('对局聊天'), // en: "Match chat"
  N_('大同盟：最多 8 名博士，两个小队'), // en: "Grand Alliance: up to 8 Doctors in two squads"
];

/** The 0.3.4-2 announcement's points (msgids): what is new since the 0.3.4 release, then 0.3.4's four main points. */
const UPDATE_POINTS = [
  N_('<@sp.leaf>房间界面加入聊天</>：座位下方显示聊天记录，每位博士的卡片上方弹出气泡'), // en: "<@sp.leaf>Chat in the room screen</>: a chat log under the seats and bubbles over each Doctor's card"
  N_('带有起手动画的技能现在会先完整播放动画再生效，与官方游戏一致'), // en: "Skills with a start animation now play it in full before they take effect, as in the official game"
  N_('每个技能都播放自己的官方音效，带专属战斗音效的时装现在也会使用它们'), // en: "Every skill plays its own official sounds, and outfits with their own battle sounds now use them"
  N_('更多官方特效：技能标记、持续伤害的命中与持续光效显示在正确的单位上'), // en: "More official effects: skill marks, damage-over-time hits and lasting glows show on the right units"
  N_('攻击慢的干员按自己的速度出手，攻击特效跟上攻击速度'), // en: "Slow attackers swing at their own speed, and attack effects keep pace with attack speed"
  N_('<@sp.leaf>蕾缪安</>、<@sp.leaf>烛煌</>、<@sp.leaf>塔露拉</>与<@sp.leaf>水月</>的特效和音效与官方一致'), // en: "<@sp.leaf>Lemuen</>, <@sp.leaf>Blaze the Igniting Spark</>, <@sp.leaf>Talulah</> and <@sp.leaf>Mizuki</> look and sound as in the official game"
  N_('新增个人头像'), // en: "Profile Icon added"
  N_('<@sp.leaf>凛御银灰</> S3 使用官方特效，20 多名干员的攻击动作与特效对齐'), // en: "Official effects for <@sp.leaf>SilverAsh the Reignfrost</>'s S3, and attack animations that match their effects for over 20 operators"
  N_('新增 7 套时装，包括<@sp.leaf>凛御银灰</>「雪覆伦城」与<@sp.leaf>薇薇安娜</>「还愿礼」'), // en: "7 new outfits, including <@sp.leaf>SilverAsh the Reignfrost</>'s Snowfall Over Londinium and <@sp.leaf>Viviana</>'s Votive Offering"
  N_('<@ba.kw>人机更聪明</>：围绕一个主盟约构筑，针对最终攻势的领袖布阵，并选择对全队有利的策略'), // en: "<@ba.kw>Smarter bots</>: they build around one main Alliance, plan the Final Assault around its Leader and pick Strategies that help the whole team"
];

/**
 * What the banner shows: the live news' entry for this page's language (its id, its lines as written, with the game's
 * colour tags), else the built-in announcement (msgids, translated here).
 * @param {ReturnType<typeof import('../../../shared/news.js').parseNews>} live
 * @param {string} [lang]
 */
export function updateNewsView(live, lang = getLang()) {
  const entry = newsEntry(live, [lang, ...langChain(lang)]);
  if (entry) return { id: live.id, title: entry.title, highlights: entry.highlights, points: entry.points, rich: true };
  // '0.3.4-2 更新' — en: "Update 0.3.4-2"; its lines carry colour tags, so they render as rich text like the live news
  return { id: UPDATE_NEWS_ID, title: t('0.3.4-2 更新'), highlights: UPDATE_HIGHLIGHTS.map((h) => t(h)), points: UPDATE_POINTS.map((p) => t(p)), rich: true };
}

export function UpdateNews() {
  const live = useStore((st) => st.liveNews);
  const view = updateNewsView(live);
  const pref = `news.${view.id}`;
  // closing remembers this id: the banner comes back only for a new one
  const [, setClosed] = useState(0);
  if (loadPref(pref, false) === true) return null;
  const dismiss = () => { savePref(pref, true); setClosed((n) => n + 1); };
  const line = (text) => (view.rich ? html`<${RichText} text=${text} />` : text);
  return html`<aside class="search-news brackets" role="note" aria-label=${view.title}>
    <div class="search-news__head">
      <${Icon} name="info" />
      <span class="search-news__tag">NEW</span>
      <span class="search-news__title">${view.rich ? line(view.title) : view.title}</span>
      <${Button} variant="ghost" size="sm" square=${true} icon="close" class="search-news__close" onClick=${dismiss} aria-label=${t('关闭提示')} title=${t('关闭提示')} />
    </div>
    <div class="search-news__body" tabindex="0">
      ${view.highlights.length ? html`<div class="search-news__highlight">
        ${view.highlights.map((h, i) => html`<p key=${i}>${line(h)}</p>`)}
      </div>` : null}
      ${view.points.length ? html`<ul class="search-news__list">
        ${view.points.map((p, i) => html`<li key=${i}>${line(p)}</li>`)}
      </ul>` : null}
    </div>
  </aside>`;
}
