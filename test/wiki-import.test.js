// Offline coverage for the browser-side arknights.wiki.gg parser used by the custom-operator draft tool
// (public/tools/wiki-import.html). No fetch, no clocks: the same wikitext always gives the same draft.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDraft, cleanWiki, parseRanges, templateBlocks, templateParams } from '../public/js/wiki-import/parser.js';

test('templates keep nested pipes and cleanWiki keeps the visible argument', () => {
  const [block] = templateBlocks('{{Talent|name=A|desc1={{Color|+23}} attack|pot=3}}', 'Talent');
  const p = templateParams(block);
  assert.equal(p.name, 'A');
  assert.ok(p.desc1.includes('{{Color|+23}} attack'), 'a nested template is one param, not a pipe split');
  assert.equal(cleanWiki(p.desc1), '+23 attack');
  assert.equal(cleanWiki('{{G|Stun|nolink=true}}'), 'Stun');
});

test('parseRanges uses the s tile as the operator and keeps every lit cell', () => {
  assert.deepEqual(parseRanges('{{Ranges|r|r}}\n{{Ranges|s|r}}\n{{Ranges|r}}'), [
    [1, 0], [1, 1], [0, 0], [0, 1], [-1, 0],
  ]);
});

test('buildDraft reads identity, stats, range, talent, skill and module with source markers', () => {
  const wikitext = [
    '{{Operator infobox',
    '|filename=char_9001_test',
    '|cnname=测试',
    '}}',
    '{{Operator data',
    '|hp0=1000,1200',
    '|hp2=1500',
    '|atk0=300,350',
    '|atk2=500',
    '|res=10',
    '|cost0=10',
    '|block=2',
    '|itvl=1.2',
    '|rdp=70',
    '|range0={{Ranges|s|r}}',
    '}}',
    '{{Talent|name=Test Talent|desc1=ATK {{Color|+23}}}}',
    '{{Skill head|name=Skill 1|sp=Attack|type=Instant}}',
    '{{Skill cell|level=7|sp=5|effect=Deal damage}}',
    '{{Operator module|title=SOL-X|module name=Mod|att1=atk, 20|effect1=ATK +20%}}',
  ].join('\n');
  const cargo = {
    name: 'Test', class: 'Vanguard', branch: 'Pioneer', faction: 'Glasgow',
    position: 'Melee', rarity: '6', trait: 'Blocks 2 enemies',
  };
  const draft = buildDraft({ page: 'Test', cargo, wikitext, revision: 123 });

  assert.equal(draft.source.revision, 123);
  assert.equal(draft.identity.charId.value, 'char_9001_test');
  assert.equal(draft.identity.professionName.value, 'Vanguard');
  assert.equal(draft.identity.trait.value, 'Blocks 2 enemies');
  assert.equal(draft.stats.maxHpE0Max.value, 1200);
  assert.equal(draft.stats.atkE2.value, 500);
  assert.equal(draft.stats.cost.value, 10);
  assert.deepEqual(draft.ranges.e0.value, [[0, 0], [0, 1]]);
  assert.equal(draft.talents[0].desc.value, 'ATK +23');
  assert.equal(draft.skills[0].name.value, 'Skill 1');
  assert.equal(draft.skills[0].level7.value.sp, '5');
  assert.equal(draft.modules[0].attrs.value.atk, 20);
  assert.equal(draft.identity.charId.from, 'wiki:Test');
  assert.equal(draft.stats.atkE2.from, 'wiki:Test');
});
