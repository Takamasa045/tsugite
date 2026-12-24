// Keep compound times together. A cue or a source clip is not the running time.
const time = /(?<![\d.])(\d+(?:\.\d+)?)\s*(?:分(?:半|\s*(\d+(?:\.\d+)?)\s*秒)?|秒)/g;
const whole = /(?:全体|完成|合計|総尺|全編|全長)(?:の)?(?:尺|長さ)?(?:は|を|で|が|:|=)?$/;
const part = /冒頭|最初|最後|ラスト|終盤|導入|本編|オープニング|エンディング|カット|ショット|シーン|クリップ|素材|原曲|楽曲|曲|歌詞|サビ|イントロ|間奏|BGM|音源|字幕|テロップ|ロゴ|タイトル|各/i;
const work = /動画|映像|短編|ショート|作品|映画|物語|昔話|民話|告知|紹介|説明|解説|広告|宣伝|台本|ループ|アニメ|ドキュメンタリー|縦型|横型|SNS|CM|MV|PV/i;
const uncertain = /[?~〜±]|未定|未確定|不明|候補|検討|目安|予定はない|ではな|じゃな|でなく|しない|不要|やめ|以外/;

// A modifier can precede the duration in the same phrase, as in "CTA不要の18秒ループ".
function separateModifier(request) {
  return request.replace(/(不要|使わない|入れない|なし|無し)(?=の?\s*[0-9０-９])/g, '$1、');
}

export function readStoryDuration(request) {
  const text = separateModifier(request.normalize('NFKC'));
  if (/(?:尺|長さ|全体)(?:は|が|:)?\s*(?:まだ)?(?:未定|未確定|不明)/.test(text)) return undefined;
  const totals = new Set();
  for (const clause of text.split(/[。!、,;\r\n]/)) {
    const times = [...clause.matchAll(time)];
    let start = 0;
    for (const [index, match] of times.entries()) {
      const before = clause.slice(start, match.index).trim();
      start = match.index + match[0].length;
      const after = clause.slice(start, times[index + 1]?.index).trim();
      const form = work.exec(after);
      const explicit = whole.test(before);
      const conversion = index > 0 && before.endsWith('を') && form;
      if (!explicit && !conversion && (part.test(before) || part.test(after.slice(0, form?.index)))) continue;

      // Accept an explicit length, a duration attached to a work, or a short
      // standalone answer. An unexplained second number makes the brief ambiguous.
      if (uncertain.test(clause) || /[+\-−\d.]$|時間$|(?:約|およそ|だいたい|ほぼ|最大|最低|から)$/.test(before)) return undefined;
      if (/^(?:程度|前後|ほど|[ぐく]らい|以内|以上|以下|未満|弱|強|台|から|まで|か|または|より|あたり|後|目|地点|ごと|ずつ|間隔|\d)/.test(after)) return undefined;
      const labelled = explicit || /(?:尺|長さ)(?:は|を|が|:|=)?$/.test(before);
      const described = form && /^(?:の|で|間の)?[^をにはでが]{0,32}$/.test(after.slice(0, form.index));
      const answer = labelled || !before || before.endsWith('を') || work.test(before);
      const exact = /^(?:間)?(?:で|に|です|でお願い(?:します)?|で(?:仕上げ|作っ)て(?:ください)?|にして(?:ください)?|に決定|にする)?$/.test(after);
      if (!described && !(answer && exact)) return undefined;

      const value = Number(match[1]);
      const seconds = match[0].endsWith('半') ? 30 : Number(match[2] ?? 0);
      if (seconds >= 60 || (seconds && !Number.isInteger(value))) return undefined;
      const total = match[0].includes('分') ? value * 60 + seconds : value;
      if (!(total > 0 && total <= 3600)) return undefined;
      totals.add(total);
    }
  }
  return totals.size === 1 ? [...totals][0] : undefined;
}

const declaration = /^(?:残したい|残す|守りたい|守る)(?:もの|こと|要素|の)?(?:は|:)[、,]?\s*/;
const missing = /(?:^|条件|制約|指定|必要|固定|統一|維持|残したいもの|残すもの)(?:は|が|:)?\s*(?:特に|まだ)?(?:ない|なし|無し|不要|ありません|いらない|決まっていない)(?:です)?$/;
const keep = /^.+(?:残す|残し|残して|残したい|守る|守って|保つ|そのまま|変えず|(?:揃|そろ)え[るて]|一致させ[るて]|合わせ[るて]|(?:固定|統一|維持)(?:する|して|したい)?)(?:ください|ほしい|です|で)?$/;
const avoid = /^.+(?:しない|使わない|入れない|つけない|付けない|含めない|変えない|禁止|不要|いらない|無し|なし)(?:で|でください|です)?$/;
const continuing = /(?:を|は)(?:維持して|固定して|統一して|揃えて|そろえて|変えずに|保ったまま|残したまま|そのままで)(?!も|いい|よい|みたい|はどう|ほしくない).+/;
const only = /^.+(?:だけ|のみ)を使う$/;

export function protectedElements(request) {
  const elements = new Map();
  for (const fragment of separateModifier(request).split(/[。．！!;；\r\n]|(?<!は)[、，,]/)) {
    const original = fragment.trim();
    if (!original || original.length > 96) continue;
    const clause = original.normalize('NFKC');
    if (/\?|未定|不明|未確定|相談したい|何を残す|ありますか/.test(clause)) continue;
    const declared = declaration.exec(clause);
    const subject = declared ? clause.slice(declared[0].length) : clause;
    if (!subject || missing.test(subject)) continue;
    if (!declared && !keep.test(clause) && !avoid.test(clause) && !only.test(clause) && !continuing.test(clause)) continue;
    if (!elements.has(clause)) elements.set(clause, original);
    if (elements.size === 8) break;
  }
  return [...elements.values()];
}
