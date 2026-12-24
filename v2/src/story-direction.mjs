// These are viewing suggestions only. They never become authored beats or music cues.
export function timingRoles(primary, request) {
  if (primary.id.startsWith('music-')) return ['主題の提示', '展開', '変化', '見せ場', '余韻'];
  if (primary.id === 'looped-short' && /静か|穏やか|ゆっくり/.test(request)) {
    return ['開始像', '小さな変化', 'つなぎ', '開始像へ復帰'];
  }
  return primary.flow;
}

// Describe one visible change in the requested setting. Avoid adding a character,
// prop or plot point to a scene whose subject is just a place.
const views = [
  [/夜道|夜の道/, '夜道', '道の奥', '明かりの端が揺れる', '遠くの物音'],
  [/湖|水面|池/, '水面', '水の映り込み', '波紋が広がる', '水音'],
  [/海|波打ち際/, '海辺', '波の縁', '波が寄せて引く', '波の音'],
  [/川|渓流/, '川の流れ', '水の筋', '流れに沿って光が移る', 'せせらぎ'],
  [/雪/, '雪景色', '雪の輪郭', '雪の上を影が横切る', '遠くの物音'],
  [/森|木立|林|木漏れ日/, '木立', '葉の重なり', '葉の間で光が揺れる', '葉擦れ'],
  [/山(?!場)|雲|空(?!間)/, '空と稜線', '雲の端', '雲の影が移る', '風の音'],
  [/雨/, '雨の景色', '雨粒の筋', '雨脚が弱まる', '雨音'],
  [/./, '景色', '光と影の境目', '影の形が少し変わる', '環境音']
];

const subjects = [
  [/陶芸|ろくろ/, '陶芸', '土の縁', '器の形'],
  [/料理|調理|レシピ/, '料理', '食材', '盛り付け'],
  [/木工|大工/, '木工', '木目', '木の仕上がり'],
  [/祭り|お祭|祭礼/, '祭り', '動きの起点', '祭りのあと'],
  [/ワークショップ|体験会/, 'ワークショップ', '実演の一場面', '体験の流れ'],
  [/セミナー|講座|教室/, '講座', '実演の一場面', '学べること'],
  [/コンサート|演奏|ライブ/, '演奏', '音を出す動き', '演奏の余韻'],
  [/イベント|会場/, 'イベント', '会場の一角', '催しの全体像'],
  [/アプリ|画面操作|ソフトウェア/, '画面操作', '操作箇所', '操作後の画面'],
  [/商品|製品/, '商品', '使う部分', '使用後の状態'],
  [/告知|案内|広告/, '企画', '目を引く細部', '体験の流れ'],
  [/記録|密着/, '当日', '動きの起点', '現場の様子'],
  [/./, 'テーマ', '細部', '仕上がり']
];

const refusal = /不要|いらない|禁止|避け|なし|無し|\bNG\b|使わない|入れない|映さない|出さない|見せない|付けない|つけない|含めない|(?<!変更|修正|削除|省略|撤去|除去|カット|差し替え)しない/i;

function context(request, protectedElements, primary) {
  const text = [request, ...protectedElements].join('。').normalize('NFKC');
  const clauses = text.split(/[。！？!、,;\n]/);
  const excludes = term => clauses.some(clause => {
    const hit = term.exec(clause);
    return hit && refusal.test(clause.slice(hit.index + hit[0].length, hit.index + hit[0].length + 18));
  });
  const positive = clauses.flatMap(line => line.split(/(?:で|の|は)(?=(?:人物|人影|効果音|音楽|ドラマ|CTA|字幕|テロップ|ロゴ))/i))
    .filter(line => !refusal.test(line)).join('。') || '未定';
  const [, place, point, change, ambient] = views.find(([pattern]) => pattern.test(positive));
  const [, subject, detail, result] = subjects.find(([pattern]) => pattern.test(positive));
  const motif = positive.match(/(?:赤い|青い|白い|黒い|黄色い|緑の|古い)?(?:傘|手紙|時計|靴|帽子|花束|鍵|風鈴|ランタン|鐘|リボン|自転車|ギター|ピアノ)/)?.[0];
  const cta = /CTA|行動喚起|申し?込|購入|予約|登録|誘導|集客/i;
  const advertise = /告知|広告|宣伝|プロモ|募集|販売|集客/.test(positive);
  const invite = !excludes(cta) && (cta.test(positive) || /CTA|Action|Push|Invitation/.test(primary.flow.at(-1)));
  const people = !excludes(/人物|人間|人影|人を|人は|顔出し|手元/) && !/無人|人のいない|人なし/.test(text);
  return {
    text, positive, excludes, place, point, change, ambient, subject, detail, result, motif, id: primary.id,
    advertise, invite, people, hands: people ? '手元' : detail,
    quiet: /静か|穏やか|ゆっくり|自然映像|風景|観察|余白/.test(positive),
    single: /ワンカット|ワンショット|長回し|一発撮り/.test(positive) || excludes(/カット割り|切り替え/),
    fixed: /(?:カメラ|画角|構図|アングル)(?:は|を)?固定|固定(?:カメラ|画角|構図)|定点/.test(positive)
  };
}

function shot(framing, action, transition, sound) {
  return { framing, action, transition, sound };
}

function landscape({ place, point, change, ambient, quiet }, loop) {
  const opening = `${place}の引き`;
  const tail = loop
    ? shot(opening, '最初と同じ明るさと位置に戻す', '終端と冒頭の輪郭と動く向きを重ねて確かめる', `${ambient}の音量を冒頭に合わせる`)
    : shot(opening, '動きが収まった景色をそのまま残す', '余白を置いて閉じる', `${ambient}の余韻まで聴かせる`);
  return {
    intent: loop ? `${place}の変化を一巡させ、継ぎ目を感じさせない。` : `${point}の変化に気づくまで、${place}をゆっくり見せる。`,
    shots: [
      shot(opening, `${point}を目印にする`, '動きが生まれるまで保つ', `${ambient}から入る`),
      shot(quiet ? '同じ画角のまま' : `${point}の寄り`, `${change}ところを見せる`, '動く方向に目を運ぶ', '近い音の変化を残す'),
      shot('手前と奥を一緒に収める', `${point}の動きを背景と見比べる`, '変化の間にひと呼吸置く', '遠くの音も残す'),
      shot(opening, `${point}を再び目印にする`, loop ? '開始像との位置のずれを詰める' : '動きが落ち着くまで待つ', '音の多い所から静かな所へつなぐ'),
      tail
    ]
  };
}

function promotion({ subject, detail, result, hands, invite, positive, id }) {
  const offer = /(?:CTA|案内文|申込先|申し込み先)[^。]{0,8}(?:変更しない|変えない|残す|指定|固定|そのまま)/i.test(positive);
  const next = /購入/.test(positive) ? '購入方法' : /予約/.test(positive) ? '予約方法' : /登録/.test(positive) ? '登録先' : /申し?込/.test(positive) ? '申し込み先' : '次の行動';
  const end = invite
    ? shot('余白を広く取った構図', offer ? '指定の案内をそのまま残す' : `確認できた${next}を一つに絞って伝える`, '行き先が伝わるまで画面を保つ', '案内の前にひと呼吸置く')
    : shot(`${subject}の全景`, `どんな体験かを${result}で伝える`, '最後の動きが収まってから閉じる', '場の音を残す');
  const problem = id === 'problem-solution' || id === 'pas';
  return {
    intent: invite ? `${subject}の魅力を実例で見せ、行動につなぐ。` : `${subject}で何を体験できるかを見せる。`,
    shots: [
      shot(`${detail}の寄り`, problem ? '困っている箇所を最初に見せる' : `${subject}の見どころを最初に見せる`, '目に留まった部分から全体へ', '動きに伴う音を先に出す'),
      shot('周囲が見える引き', problem ? '動きが止まる原因を追う' : `${subject}を体験する場面を見せる`, '動きの始まりに合わせて寄る', '場の広がりを聴かせる'),
      shot(`${hands}の寄り`, `${subject}で何が変わるかを一動作で示す`, '動きが止まるところでつなぐ', '動作の音を前に出す'),
      shot(`${hands}と周囲を一緒に収める`, `${result}を確認できる実例で伝える`, '見比べる間を置く', '実例に伴う音を残す'),
      end
    ]
  };
}

function record({ subject, detail, hands, people }) {
  return {
    intent: `${subject}の現場で起きたことを、実際の順序で伝える。`,
    shots: [
      shot(`${subject}の現場を引きで`, '場の広さと動きの出所を見せる', '動き始めを次へつなぐ', '現場の音から入る'),
      shot(`${hands}の寄り`, `${detail}の変化を実際の順に追う`, '一つの動作の途中で角度を替える', '前の場面の音を少し残す'),
      shot('動き全体が入る距離', '記録の核になる一場面を通して見せる', '途中で切らずに待つ', 'その場で録れた音を優先する'),
      shot(people ? '動きと周囲の反応が入る引き' : '冒頭と同じ引き', '一連の動きのあとに残る様子で結ぶ', '動きの終わりより少し長く残す', '現場の余韻まで残す')
    ]
  };
}

function explain({ subject, result, detail, hands, positive }) {
  const screen = /アプリ|ソフト|画面/.test(positive);
  const focus = screen ? '操作箇所' : hands;
  return {
    intent: `${subject}の要点を示し、見た人が自分で結果を確かめられるようにする。`,
    roleIndex: { Example: 2, 具体例: 2, 手順: 1, つまずき回避: 3 },
    shots: [
      shot(`${result}の全体`, '最初にどこを見ればよいか示す', '要点の位置を次の画でも揃える', '要点のあとに間を置く'),
      shot(`${focus}の寄り`, `${detail}が変化する理由を動きで示す`, '始まりと終わりを見せてから進む', '変化が起きる音を残す'),
      shot('前後を同じ大きさで', `${subject}の実例で違いを見比べる`, '同じ位置で切り替える', '比較する間は音を控える'),
      shot(`${focus}が見える角度`, 'つまずきやすい箇所を止めて見せる', '判断の目印を残して次へ', '次の手順まで間を空ける'),
      shot('冒頭と同じ画角', `${result}を見て確かめる点を一つ示す`, '確認する時間を残して終える', '最後の動作音が消えるまで待つ')
    ]
  };
}

function story({ motif, people, positive, excludes }) {
  const dialogue = people && /対談|台詞|セリフ|会話|二人|ふたり/.test(positive) && !excludes(/台詞|セリフ|会話/);
  const focal = motif ?? (dialogue ? '二人の距離' : people ? '主役の立ち位置' : '中心の形');
  const turn = dialogue ? '言葉を受けた側の反応' : people ? '選択が見える仕草' : '変化が起こる瞬間';
  return {
    intent: `${focal}を手がかりに、始まりと結末の違いを見せる。`,
    roleIndex: { きっかけ: 1, 迷い: 2, 選択: 3, 最終決断: 3, 転: 3, 変化後: 5 },
    shots: [
      shot('周囲まで見える引き', `${focal}と周囲の位置関係を示す`, '動いた先へ視線をつなぐ', '場の音で場所を伝える'),
      shot(`${focal}を中心に`, 'いつもの動きが途切れる瞬間を拾う', '動きが止まった所で切る', '途切れた音のあとに間を置く'),
      shot(people ? '仕草が読める距離' : '変化する箇所の寄り', '動き出す前のためを残す', 'わずかな動きを待つ', '周囲の音を薄くする'),
      shot(motif ? `${motif}の寄り` : '動きの起点が見える距離', `${turn}を一続きで見せる`, '決め手になる動作でつなぐ', dialogue ? '言葉の後の間を残す' : '動作の音を際立たせる'),
      shot('動きの先まで入る引き', '動きが周りに及ぼした変化を見せる', '動きの方向を保つ', '周囲の音が戻るのを待つ'),
      shot('冒頭と同じ構図', `${focal}を目印に、変化の前後を見比べる`, '違いに気づける間を残して閉じる', '最後の音が消えるまで残す')
    ]
  };
}

function musicVideo({ motif }) {
  const symbol = motif ?? '一つのモチーフ';
  return {
    intent: `${symbol}を繰り返し、見える範囲を変えて印象を変える。`,
    shots: [
      shot(`${symbol}の寄り`, '特徴的な輪郭を一つ見せる', '輪郭の向きを次へつなぐ', '音源を確認して入りを決める'),
      shot('背景まで入る引き', `${symbol}のある場所を見せる`, '同じ形を画面の別の位置へ', '音の広がりを聴いて調整する'),
      shot('別の角度からの寄り', '先ほど隠れていた面を見せる', '動きの方向を反転する', '音の変化を聴いて選ぶ'),
      shot('動き全体が入る引き', '最も大きな動きを一度だけ見せる', '動きが収まるまで保つ', '音源を聴いて強調点を決める'),
      shot('冒頭と同じ角度', `${symbol}の輪郭だけを残す`, '形が読み取れる間を残す', '音源の終わり方に合わせて決める')
    ]
  };
}

// The structure supplies the roles. Within it, direct the requested experience.
const approaches = [
  [(id) => id === 'looped-short', c => landscape(c, true)],
  [(id, c) => id.startsWith('music-') || /MV|ミュージックビデオ/i.test(c.positive), musicVideo],
  [(_, c) => c.advertise || c.invite, promotion],
  [(id, c) => /^(?:digest|documentary-|interview-|testimonial-)/.test(id) || /記録|密着|取材/.test(c.positive), record],
  [(id, c) => /^(?:tutorial|prep|case-study|comparison-decision|myth-fact-reframe|problem-solution)$/.test(id) || /手順|説明|解説/.test(c.positive), explain],
  [(_, c) => c.quiet || c.place !== '景色' && !/物語|短編|主人公/.test(c.positive), c => landscape(c, false)],
  [(id, c) => /^(?:inverted-pyramid|before-after-bridge)$/.test(id) && !/台本|脚本|物語|昔話/.test(c.positive), explain],
  [() => true, story]
];

function adapt(shot, c, first, last, music) {
  const { text, positive, excludes } = c;
  const advice = { ...shot };
  const close = /(?:寄り|アップ)(?:だけ|のみ)|手元(?:だけ|のみ)/.test(positive);
  if (close || c.fixed || c.single) {
    advice.framing = close ? (c.people && /手元/.test(positive) ? '手元の寄り' : '寄りのまま') : '同じ固定画角';
    if (!last) advice.transition = '画面内の動きで次へつなぐ';
  }
  if (first && c.people && /衣装/.test(positive) && !excludes(/衣装/)) advice.action += '。衣装を全編で揃える';
  if (last && /ロゴ/.test(positive) && !excludes(/ロゴ/)) advice.action += '。指定のロゴを残す';
  const silent = /無音|(?<!効果|環境|自然|原|水|雨)音(?:声)?(?:は|を)?(?:なし|無し|入れない|不要)/.test(text) && !excludes(/無音/);
  const tailOnly = /(?:最後|終盤|ラスト)[^。！？、,]{0,10}無音/.test(text);
  const headOnly = /(?:冒頭|最初)[^。！？、,]{0,10}無音/.test(text);
  const original = positive.match(/(環境音|現場の音|原音|波の音|水音|風の音|雨音|自然音)(?:だけ|のみ|を残|はそのまま)/)?.[1];
  if (silent && (!tailOnly && !headOnly || tailOnly && last || headOnly && first)) advice.sound = '無音を保つ';
  else if (original) advice.sound = last ? `${original}の余韻を残す` : `${original}を保つ`;
  else if (music === 'unknown' && !/MV|ミュージックビデオ/i.test(positive) && !excludes(/曲|音楽/)) advice.sound = '音源を確認して決める';
  return advice;
}

export function directStory({ request, primary, allocation, protectedElements = [], music }) {
  const c = context(request, protectedElements, primary);
  const [, direct] = approaches.find(([matches]) => matches(primary.id, c));
  const { intent, shots, roleIndex } = direct(c);
  const roles = allocation?.phases.map(phase => phase.role) ?? timingRoles(primary, request);
  const stages = roles.map((role, i) => {
    const last = i === roles.length - 1;
    const index = roleIndex?.[role] ?? Math.round(i * (shots.length - 1) / Math.max(1, roles.length - 1));
    return { role, ...adapt(shots[index], c, i === 0, last, music) };
  });
  return { intent: allocation ? intent : `尺は未定。${intent}`, stages };
}
