import { SUBSKILL_SHORT } from '../data/expectLabels';
import { MIN_CANDY_SAVED, MIN_GAIN, type Change, type IngChange, type MintAdvice, type Saved, type SeedAdvice, type SeedOption } from '../lib/items';
import { fmt } from '../lib/compute';
import type { Evaluation } from '../lib/select';
import { IngIcon, f1 } from './IvCard';
import { GRADE, ROLE_AS, ROLE_JA } from './Judge';

export const SEED_LABEL: Record<SeedAdvice['verdict'], string> = { use: '使う価値あり', maybe: '候補', wait: 'まだ待つ', hold: '温存', none: '使えない' };
export const MINT_LABEL: Record<MintAdvice['verdict'], string> = { use: '使う価値あり', maybe: '候補', hold: '温存', none: '必要なし' };

const short = (key: string) => SUBSKILL_SHORT[key] ?? key;
const names = (os: SeedOption[]) => os.map((o) => short(o.from)).join('・');
const signed = (n: number) => { const r = Math.round(n); return r > 0 ? `+${r}%` : r < 0 ? `−${-r}%` : '±0%'; };

/** 伸びが足りない・続行のままなど、使うほどではない理由 */
const poorReason = (c: Change) => (Math.max(c.role, c.total) < MIN_GAIN
  ? '使っても伸びはわずかです。'
  : '使っても「続行」のままです。先にもっと良い子を探すほうが得です。');

export function seedText({ verdict, now, later }: SeedAdvice, currentLv: number): string {
  const good = (o: SeedOption) => o.fit !== 'poor';
  const next = later[0];
  if (verdict === 'none') return '上げられるサブスキルがありません。';
  if (verdict === 'wait') {
    const aim = later.find(good)!;
    const rivals = now.length + later.filter((o) => o.openLv <= aim.openLv).length;
    return `本命の${short(aim.from)}はLv${aim.openLv}で開きます。${now.length > 0 ? `今使うと${names(now)}のほうが上がってしまいます。` : '今はまだ使えません。'}${rivals > 1 ? `開いた後も、上がるのは${rivals}つのうちどれか1つ（ランダム）です。` : '開けば確実に上がります。'}`;
  }
  if (verdict === 'hold') return now.length === 0 ? `今は上げられるサブスキルが開いていません。Lv${next.openLv}で${short(next.from)}が開いても、使うほどの伸びはありません。` : poorReason([...now, ...later].sort((a, b) => Math.max(b.role, b.total) - Math.max(a.role, a.total))[0]);
  if (now.length === 1) {
    return `今（Lv${currentLv}）なら、確実に${short(now[0].from)}が上がります。${next ? `Lv${next.openLv}になると${short(next.from)}も候補に入り、ランダムになるので、その前に使うのがおすすめです。` : ''}`;
  }
  const hits = now.filter(good);
  return hits.length === now.length
    ? `${names(now)}のどれか1つがランダムで上がります。どれが上がっても効果があります。`
    : `狙いは${names(hits)}ですが、上がるのは${now.length}つのうちどれか1つ（ランダム）で、当たりは${now.length}分の${hits.length}です。`;
}

export function mintText(m: MintAdvice, specialty: Evaluation['specialty']): string {
  if (m.verdict === 'none') return '性格の補正がないので、使っても変わりません。';
  if (m.suits) return `今の性格は${ROLE_AS[specialty]}に合っています。使うと${ROLE_JA[specialty]}が減ります。`;
  if (m.forCandy) return '能力はほぼ変わらず、EXP↓が消えて必要なアメが大きく減ります。使うなら育てる前がおすすめです。';
  if (m.verdict === 'hold') {
    if (m.saved.candy <= 0 || Math.max(m.role, m.total) >= MIN_GAIN) return poorReason(m);
    if (m.after === 'go') return 'EXP↓が消えてアメは減りますが、「続行」のままです。先にもっと良い子を探すほうが得です。';
    return m.saved.candy >= MIN_CANDY_SAVED ? 'EXP↓が消えてアメは減りますが、総合力が下がります。' : 'EXP↓は消えますが、能力は伸びず、減るアメも多くありません。';
  }
  const exp = m.exp === 'up' ? 'EXP↑も消えるので、目標Lvまで育ててから使うのがおすすめです。' : m.exp === 'down' ? 'EXP↓も消えるので、育てる前に使うと得です。' : '';
  return `性格の下降が消えて、${m.role >= MIN_GAIN ? `${ROLE_AS[specialty]}として` : '総合力が'}伸びます。${exp}`;
}

/** かけらは大きいので万単位にする */
const shards = (n: number) => (n >= 10000 ? `${Math.round(n / 10000)}万` : fmt(n));
const change = (n: number, f: (x: number) => string) => (n > 0 ? `−${f(n)}` : `+${f(-n)}`);

export function Row({ label, sub, c, role, saved, ings }: { saved?: Saved; ings?: IngChange[]; label: string; sub?: string; c: Change; role: string }) {
  return (
    <li>
      <span>{label}{sub && <small>{sub}</small>}</span>
      <span>{role} <b>{signed(c.role)}</b></span>
      <span>総合 <b>{signed(c.total)}</b></span>
      <span>{c.before === c.after ? `${GRADE[c.after].short}のまま` : <>{GRADE[c.before].short}→<b>{GRADE[c.after].short}</b></>}</span>
      {!!ings?.length && (
        <span className="item-ings">
          {ings.map((x) => {
            // 画面の数字どうしの差と合うよう、丸めてから引く
            const diff = (Math.round(x.after * 10) - Math.round(x.before * 10)) / 10;
            return <span key={x.name}><IngIcon name={x.name} label={x.label} emoji={x.icon} />{f1(x.before)} → <b>{f1(x.after)}個</b><small>{diff < 0 ? '−' : '+'}{f1(Math.abs(diff))}</small></span>;
          })}
        </span>
      )}
      {!!saved?.candy && <span className="item-saved">通常アメ <b>{change(saved.candy, fmt)}個</b>・かけら <b>{change(saved.shards, shards)}</b><small>今からLv{saved.to}まで</small></span>}
    </li>
  );
}

/** 上がるサブスキルごとの変化。食材とくいの子は、食材の数も出す */
export function SeedRows({ seed: { now, later, lv }, currentLv, role }: { seed: SeedAdvice; currentLv: number; role: string }) {
  const options = [...now, ...later];
  return (
    <>
      <ul className="item-changes">
        {options.map((o) => <Row key={o.slot} label={`${short(o.from)} → ${short(o.to)}`} sub={o.openLv > currentLv ? `Lv${o.openLv}で開く` : undefined} c={o} role={role} ings={o.ings} />)}
      </ul>
      {options.some((o) => o.ings.length > 0) && <p className="note item-ings-note">食材の数は、Lv{lv}のときの1日分です。</p>}
    </>
  );
}

/** サブスキルのたね・まっしろミントを、この個体に使うかの助言 */
export function ItemAdvice({ advice: { seed, mint }, specialty, currentLv }: {
  advice: { seed: SeedAdvice; mint: MintAdvice }; specialty: Evaluation['specialty']; currentLv: number;
}) {
  const role = ROLE_JA[specialty];
  const options = [...seed.now, ...seed.later];
  return (
    <>
      <h3>たね・ミントを使うか <small>使った後の姿で判定</small></h3>
      <div className="item-advice">
        <div className="item-advice-head">サブスキルのたね <b className={'v-' + seed.verdict}>{SEED_LABEL[seed.verdict]}</b></div>
        <p>{seedText(seed, currentLv)}</p>
        {options.length > 0 && <SeedRows seed={seed} currentLv={currentLv} role={role} />}
        {options.some((o) => o.to === 'Skill Level Up M') && <p className="note">スキルLvは、メインスキルのたねでも上げられます。</p>}
      </div>
      <div className="item-advice">
        <div className="item-advice-head">まっしろミント <b className={'v-' + mint.verdict}>{MINT_LABEL[mint.verdict]}</b></div>
        <p>{mintText(mint, specialty)}</p>
        {mint.verdict !== 'none' && <ul className="item-changes"><Row label="性格の補正なし" c={mint} role={role} saved={mint.saved} /></ul>}
      </div>
    </>
  );
}
