import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directStory } from '../src/story-direction.mjs';
import { consult, loadStoryCatalog } from '../src/story.mjs';

async function propose(request, options = {}) {
  return (await consult({ request, ...options, brief: true })).staging;
}

test('advice follows each allocated role without changing the catalog or authored data', async () => {
  for (const { id } of (await loadStoryCatalog()).frameworks) {
    const { recommendation, draft, staging } = await consult({ request: id, entry: 'decided', seconds: 37.125 });
    const { primary, allocation } = recommendation;
    const input = { request: id, primary, allocation, protectedElements: draft.protected_elements, music: draft.music.status };
    const original = structuredClone(input);
    const { intent, stages } = directStory(input);
    assert.ok(intent.trim());
    assert.deepEqual(staging, { intent, stages });
    assert.ok(!('staging' in draft));
    assert.ok(draft.beats.every(b => b.visible_action.status === 'undecided'));
    assert.deepEqual(stages.map(s => s.role), allocation.phases.map(p => p.role), id);
    for (const { framing, action, transition, sound } of stages) {
      for (const line of [framing, action, transition, sound]) assert.ok(line.trim(), id);
    }
    assert.deepEqual(input, original, id);
  }
});

test('a quiet loop closes on its first frame, using the subject and the sound restriction', async () => {
  const road = await propose('冬の夜道の静かな18秒ループ。最初と最後のフレームを一致させる。無音。');
  assert.match(JSON.stringify(road.stages), /夜道/);
  assert.ok(road.stages.every(stage => /無音/.test(stage.sound)));
  assert.match(road.stages.at(-1).transition, /冒頭|開始像|最初/);
  assert.doesNotMatch(JSON.stringify(road), /申込|人物|主人公|寄り|彩度|フック/);
  const water = await propose('静かな湖のループ。波の音だけを使う。長さは未定。');
  assert.match(water.intent, /未定/);
  assert.match(JSON.stringify(water.stages), /水面|湖/);
  assert.match(water.stages.at(-1).sound, /波/);
  assert.ok(water.stages.every(stage => !('start' in stage || 'end' in stage)));
});

test('promotions respect an existing invitation, no invitation, and a protected end logo', async () => {
  const invite = await propose('30秒の陶芸ワークショップ告知。申し込みを促す。最後のロゴは固定。');
  assert.match(JSON.stringify(invite.stages), /陶芸|土|ろくろ/);
  assert.match(JSON.stringify(invite.stages.at(-1)), /申込|申し込/);
  assert.match(JSON.stringify(invite.stages.at(-1)), /ロゴ/);
  const kept = await propose('AIDA型を採用した告知。CTAは変更しない。');
  assert.match(kept.stages.at(-1).action, /そのまま|指定|既存/);
  const no = await propose('30秒の陶芸ワークショップ告知。CTA不要。字幕を入れない。');
  assert.doesNotMatch(JSON.stringify(no), /申込|申し込|購入|CTA|字幕|テロップ|誘導/);
  assert.match(JSON.stringify(no.stages.at(-1)), /陶芸|作品|体験|仕上がり/);
});

test('a record, a tutorial, and a drama have different subjects and endings', async () => {
  const record = await propose('45秒の祭りの記録。現場の音だけを使う。');
  const tutorial = await propose('料理の作り方のチュートリアル。手元の寄りだけを使う。');
  const drama = await propose('主人公が選択する短編物語。赤い傘を残す。');
  assert.match(JSON.stringify(record.stages), /祭り/);
  assert.ok(record.stages.every(s => /現場/.test(s.sound)));
  assert.ok(tutorial.stages.every(s => /手元/.test(s.framing) && !/引き/.test(s.framing)));
  assert.match(JSON.stringify(tutorial.stages), /料理|食材/);
  assert.match(JSON.stringify(drama.stages), /赤い傘/);
  assert.match(JSON.stringify(drama.stages.at(-1)), /選択|変化|前後|変わ/);
  assert.notEqual(record.stages.at(-1).transition, drama.stages.at(-1).transition);
});

test('unheard music never receives a lyric, a beat, a guessed musical section or a time', async () => {
  for (const seconds of [undefined, 90]) {
    const proposal = await propose('赤い傘をモチーフにしたMV。曲は未確認。歌詞の時刻は不明。', { seconds });
    assert.match(JSON.stringify(proposal.stages), /赤い傘/);
    assert.match(proposal.stages[0].sound, /確認|未定/);
    assert.doesNotMatch(JSON.stringify(proposal), /メロ|サビ|拍|歌詞|\d+秒|"start"|"end"|"cues"/);
  }
});

test('constraints supplied separately take priority over defaults', () => {
  const primary = { id: 'digest', flow: ['見どころ', '連続カット', '代表シーン', 'まとめ'] };
  const proposal = directStory({ request: 'ワークショップの記録', primary, allocation: null,
    protectedElements: ['カメラ固定', '人物は映さない', '無音'], music: 'not_applicable' });
  assert.ok(proposal.stages.every(s => /固定/.test(s.framing) && /無音/.test(s.sound)));
  assert.doesNotMatch(JSON.stringify(proposal), /手元|人物|表情|参加者|顔/);
});

test('stage actions fit the framework, and a protected object stays recognisable', async () => {
  const lesson = await propose('PREP型を採用した料理の解説。');
  assert.match(lesson.stages.find(stage => stage.role === 'Example').action, /実例|具体例/);
  const ad = await propose('問題解決型を採用した商品広告。');
  assert.match(ad.stages.find(stage => stage.role === '問題').action, /困|つまずき|不便/);
  const fiction = await propose('主人公の赤い傘はそのまま。衣装を固定。短編の物語。');
  assert.match(JSON.stringify(fiction.stages), /衣装/);
  assert.doesNotMatch(fiction.stages.at(-1).action, /赤い傘がどう変わる|赤い傘がどう変わった/);
});

test('silence can apply to just the end, and excluding effects leaves the original sound', async () => {
  const tail = await propose('1分のMVの最後5秒は無音。');
  assert.doesNotMatch(tail.stages[0].sound, /無音/);
  assert.match(tail.stages.at(-1).sound, /無音/);
  const live = await propose('祭りの記録。効果音なし。原音を残す。');
  assert.ok(live.stages.every(s => /原音/.test(s.sound)));
});
