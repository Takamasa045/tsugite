import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protectedElements, readStoryDuration } from '../src/story-input.mjs';

test('story duration comes from the requested work and is expressed in seconds', () => {
  for (const [request, seconds] of [
    ['1分30秒の短編。残したいのは主人公の赤い傘。', 90],
    ['30秒のワークショップ告知。4カットで主人公の衣装を統一する。', 30],
    ['冬の夜道の静かな18秒ループ。最初と最後のフレームを一致させる。', 18],
    ['昔話を1分で。主役と衣装は固定。', 60],
    ['長さは １ 分 ０３．５ 秒。', 63.5],
    ['尺：０．５分', 30],
    ['１２．５秒の動画', 12.5],
    ['60分の記録映像', 3600],
    ['全体30秒、冒頭は3秒、ラスト5秒。', 30],
    ['冒頭は3秒。全体で45秒のイベント告知。最後のロゴは固定。', 45],
    ['MV。拍の時刻は未確認。尺は60秒。', 60],
    ['素材は2分。完成尺は40秒。', 40],
    ['30秒の素材を15秒の映像に。', 15],
    ['1分のMVの最後5秒は無音。', 60],
    ['1分半の短編。', 90],
  ]) assert.equal(readStoryDuration(request), seconds, request);
});

test('a partial duration or a music cue cannot set the running time', () => {
  for (const request of [
    '冒頭3秒でロゴ。', 'ラストは5秒。', '冒頭の3秒の映像を差し替えたい。',
    '素材尺は90秒。', '30秒の素材を使う。', '曲は2分30秒。', '10秒のサビを使うMV。',
    '曲の一部を15秒で。', '字幕は3秒間。', '3秒のカットを5つ。', '30秒地点で切り替え。',
  ]) assert.equal(readStoryDuration(request), undefined, request);
});

test('uncertain, conflicting or invalid durations stay undecided', () => {
  for (const request of [
    '長さは未定。', '全体の尺は未定。30秒の案。', '約30秒の短編', '1分くらい', '30秒以内',
    '15〜30秒の動画', '15秒から30秒', '30秒か45秒', '30秒の告知、60秒の告知。',
    '30秒の動画？', '30秒ではない', '30秒にはしない', '30秒の動画は不要。',
    '尺は30秒より短く。', '尺は30秒を超えない。', '尺は30秒間隔。',
    '0秒の短編', '－15秒の短編', '3601秒', '1分60秒', '1分30', '1.2.3秒', '1時間30分',
  ]) assert.equal(readStoryDuration(request), undefined, request);
});

test('keeps explicit positive and negative clauses in the original wording', () => {
  assert.deepEqual(protectedElements('1分30秒の短編。残したいのは主人公の赤い傘。'), ['残したいのは主人公の赤い傘']);
  assert.deepEqual(protectedElements('30秒のワークショップ告知。4カットで主人公の衣装を統一する。残したいのは最後の手書きのロゴ。'),
    ['4カットで主人公の衣装を統一する', '残したいのは最後の手書きのロゴ']);
  assert.deepEqual(protectedElements('最初と最後のフレームを一致させる。主役と衣装は固定。'),
    ['最初と最後のフレームを一致させる', '主役と衣装は固定']);
  assert.deepEqual(protectedElements('昔話の起こりと余韻を残し、広告の締めにはしない。ＣＴＡ不要。人物の成長は使わない。'),
    ['昔話の起こりと余韻を残し', '広告の締めにはしない', 'ＣＴＡ不要', '人物の成長は使わない']);
  assert.deepEqual(protectedElements('衣装を揃える。声を変えない。元の色を残して。'),
    ['衣装を揃える', '声を変えない', '元の色を残して']);
  assert.deepEqual(protectedElements('残したいのは、赤い傘。色は変えないでください。'),
    ['残したいのは、赤い傘', '色は変えないでください']);
  assert.deepEqual(protectedElements('冒頭は3秒。全体で45秒のイベント告知。最後のロゴは固定。'), ['最後のロゴは固定']);
  assert.deepEqual(protectedElements('MV。拍の時刻は未確認。尺は60秒。'), []);
  assert.deepEqual(protectedElements('手元の寄りだけを使う。自然光のみを使う。音楽を使う。'),
    ['手元の寄りだけを使う', '自然光のみを使う']);
});

test('unspecified protection and unrelated requests supply no constraints', () => {
  for (const request of [
    '静かな冬。主人公は赤い傘を持つ。', '残したいのは未定。', '残したいものは特になし。',
    '残すものはありません。', '固定は不要。', 'なし。不要。', '何を残すか相談したい。',
    '固定条件は特になし。', '制約は特になし。', '残したいものはまだ決まっていない。', '残す必要なし。',
    '主役を固定するかは未定。', '衣装を揃える必要はない。', '背景は変えない？',
  ]) assert.deepEqual(protectedElements(request), [], request);
});

test('keeps up to eight distinct clauses in request order', () => {
  const clauses = ['ドラマ・CTA不要', '主役は固定', '声を揃える', '音を残す', '色を変えない',
    '背景はそのまま', '字幕なし', '解説はいらない', '衣装を統一'];
  assert.deepEqual(protectedElements([clauses[0], ...clauses].join('。')), clauses.slice(0, 8));
});

test('continuity requests stay visible when the duration follows in the same sentence', () => {
  assert.deepEqual(protectedElements('冬の夜道。同じ人物の衣装を維持して静かな18秒ループ。'),
    ['同じ人物の衣装を維持して静かな18秒ループ']);
  assert.deepEqual(protectedElements('衣装は固定してもいいですか？'), []);
});
