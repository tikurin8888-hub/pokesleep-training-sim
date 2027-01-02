import { describe, expect, test } from 'vitest';
import { boxOf, defaultExpectSettings, defaultSelectSettings, newIvEntry, registerIv, type IvEntry } from '../model';
import { RANK_LEVELS, bestAt, boxGathers, carrierGroups, compareEvals, conditionLevels, decidedBy, favExpect, sameBest, compareForm, finalForm, groupVerdict, lookalikes, marksOf, pickGroups, rivalsOf, skillLvMatters, type Ranked } from './rank';
import { computeIv, favoriteBerries, withFavorite } from './expect';
import { asCarrier, carrierOf, evaluate, heavySteps } from './select';

const sel = defaultSelectSettings();
const run = (e: IvEntry) => {
  const g = heavySteps(e, defaultExpectSettings());
  for (;;) { const r = g.next(); if (r.done) return evaluate(e, r.value, sel); }
};
const GOOD = ['Ingredient Finder M', 'Helping Speed M', 'Ingredient Finder S', null, null];
const MID = ['Skill Trigger S', 'Ingredient Finder M', 'Helping Speed S', null, null];
const BAD = ['Sleep EXP Bonus', 'Skill Trigger S', 'Dream Shard Bonus', null, null];
const mk = (subSkills: (string | null)[], p: Partial<IvEntry> = {}) =>
  newIvEntry('Bulbasaur', { candidate: true, evolveTo: 'Venusaur', nature: 'Quiet', subSkills, ...p });
const bad = () => mk(BAD, { nature: 'Adamant', ingredient: 'ABC' });

/** 画面と同じ手順で、1グループの順位と判断を出す */
const judge = (ivs: IvEntry[], lv = 60) => {
  const [g] = pickGroups(ivs, lv);
  const ranked: Ranked[] = g.forms
    .map((f) => ({ id: f.id, owned: g.owned.some((o) => o.id === f.id), ev: run(f) }))
    .sort((a, b) => compareEvals(a.ev, b.ev));
  return { ids: ranked.map((r) => r.id), v: groupVerdict(ranked)! };
};

describe('厳選のグループ分け', () => {
  test('同じ系統をまとめ、ボックスの同じ系統だけを比較相手に入れる', () => {
    const a = mk(GOOD), b = newIvEntry('Ivysaur', { candidate: true, evolveTo: 'Venusaur' }), c = newIvEntry('Pikachu', { candidate: true });
    const owned = newIvEntry('Venusaur', { currentLv: 55 }), other = newIvEntry('Charizard');
    const gs = pickGroups([owned, a, c, other, b], 60);
    expect(gs.map((g) => g.candidates.map((e) => e.id))).toEqual([[a.id, b.id], [c.id]]);
    expect(gs.map((g) => g.owned.map((e) => e.id))).toEqual([[owned.id], []]);
    expect(pickGroups([owned, other], 60)).toEqual([]);
  });
  test('リージョンフォームは別のポケモンとして比べ、大きさの違いはまとめる', () => {
    const c = (key: string) => newIvEntry(key, { candidate: true });
    const quag = newIvEntry('Quagsire'), clod = newIvEntry('Clodsire');
    const gs = pickGroups([quag, clod, c('Wooper'), c('Wooper (Paldea)')], 60);
    expect(gs.map((g) => g.owned.map((e) => e.id))).toEqual([[quag.id], [clod.id]]);
    expect(pickGroups([c('Pumpkaboo (Small)'), c('Pumpkaboo (Jumbo)')], 60)).toHaveLength(1);
  });
  test('個体の印は登録順で、あとから追加しても前の子の印は変わらない', () => {
    const owned = newIvEntry('Venusaur'), a = mk(GOOD), other = newIvEntry('Pikachu'), b = mk(BAD);
    const marks = (ivs: IvEntry[], lv: number) => { const m = marksOf(pickGroups(ivs, lv)[0], ivs); return [owned, a, b].map((e) => m.get(e.id)); };
    expect(marks([owned, a, other], 60)).toEqual(['A', 'B', undefined]);
    expect(marks([owned, a, other, b], 30)).toEqual(['A', 'B', 'C']);
  });
  test('ボックスの子は、厳選中の子と同じ進化先で比べる', () => {
    const cand = newIvEntry('Eevee', { candidate: true, evolveTo: 'Sylveon' });
    const [g] = pickGroups([cand, newIvEntry('Eevee')], 60);
    expect(g.forms.map((f) => f.evolveTo)).toEqual(['Sylveon', 'Sylveon']);
    expect(finalForm('Bulbasaur')).toBe('Venusaur');
    expect(finalForm('Venusaur')).toBeNull();
  });
});

describe('素質だけの比較', () => {
  test('Lv・リボン・たねで上げたスキルLvが違っても、同じ素質なら同じ評価', () => {
    const subs = ['Skill Level Up S', 'Ingredient Finder M', 'Helping Speed M', null, null];
    const fresh = run(compareForm(mk(subs, { currentLv: 5 }), 60, 'Venusaur'));
    const grown = run(compareForm(newIvEntry('Venusaur', { currentLv: 64, nature: 'Quiet', subSkills: subs, ribbon: 4, skillLevel: 7 }), 60, null));
    expect(fresh.result.level).toBe(60);
    expect(grown.result.skillLevel).toBe(fresh.result.skillLevel);
    expect(grown.result.total).toBeCloseTo(fresh.result.total, 6);
    expect(compareEvals(fresh, grown)).toBe(0);
  });
});

describe('順位と判断', () => {
  test('良い順に並べ、1位を登録する', () => {
    const a = bad(), b = mk(MID), c = mk(GOOD);
    const { ids, v } = judge([a, b, c]);
    expect(ids).toEqual([c.id, b.id, a.id]);
    expect(v).toMatchObject({ kind: 'take', rank: 0, beatsOwned: null });
    expect(v.best.id).toBe(c.id);
    expect(v.best.ev.grade).toBe('stop');
  });
  test('いちばん良い子でも続行なら、全部見送り', () => {
    const { v } = judge([bad(), bad()]);
    expect(v.kind).toBe('pass');
    expect(v.closeRank).toBe(1); // 同じ内容なので互角
  });
  test('1位の決め手が総合力で、食材なら別の子が良いときは、その順位も出す', () => {
    const total = mk(GOOD, { ingredient: 'AAB' }), ing = mk(MID, { nature: 'Mild' });
    const { ids, v } = judge([ing, total]);
    expect(ids).toEqual([total.id, ing.id]);
    expect(v).toMatchObject({ by: 'total', otherRank: 1 });
    expect(judge([mk(GOOD), bad()]).v.otherRank).toBeNull();
  });
  test('ボックスにもっと良い子がいれば見送り、新しい子が上なら登録', () => {
    const owned = (subSkills: (string | null)[]) => newIvEntry('Venusaur', { currentLv: 30, nature: 'Quiet', subSkills });
    const best = owned(GOOD);
    const lose = judge([best, mk(MID)]);
    expect(lose.ids[0]).toBe(best.id);
    expect(lose.v).toMatchObject({ kind: 'owned', rank: 1, beatsOwned: false });
    expect(judge([owned(BAD), mk(GOOD)]).v).toMatchObject({ kind: 'take', rank: 0, beatsOwned: true });
  });
});

test('登録すると厳選から外れてボックスに入り、その時点の内容が残る', () => {
  const e = mk(GOOD);
  expect(boxOf([e])).toEqual([]);
  const r = registerIv(e);
  expect(boxOf([r])).toEqual([r]);
  expect('candidate' in r).toBe(false);
  expect(r.base).toMatchObject({ pokemon: 'Bulbasaur', evolveTo: 'Venusaur', subSkills: GOOD });
});

test('最後の姿が同じ個体が2匹以上いるときだけ、見分けの対象にする', () => {
  const a = newIvEntry('Bulbasaur'), b = newIvEntry('Venusaur'), c = newIvEntry('Pikachu');
  const umbreon = newIvEntry('Eevee', { evolveTo: 'Umbreon' }), sylveon = newIvEntry('Sylveon');
  expect(lookalikes([a, b, c, umbreon, sylveon])).toEqual(new Set([a.id, b.id]));
});

test('Lv80（予測）では、5枠目のサブスキルも順位に入る', () => {
  const at = (last: string, lv: number) => computeIv(compareForm(newIvEntry('Venusaur', { currentLv: 5, candidate: true, subSkills: ['Helping Speed S', null, null, null, last] }), lv, null), defaultExpectSettings()).target!.total;
  expect(RANK_LEVELS).toContain(80);
  expect(at('Ingredient Finder M', 70)).toBe(at('Sleep EXP Bonus', 70));
  expect(at('Ingredient Finder M', 80)).toBeGreaterThan(at('Sleep EXP Bonus', 80));
});

describe('スキルLvを最大まで上げた場合', () => {
  const form = (pokemon: string, nature: string, subs: string[], max: boolean, skillLevel = 1) =>
    run(compareForm(newIvEntry(pokemon, { nature, skillLevel, subSkills: [...subs, null, null, null, null, null].slice(0, 5) }), 60, null, max));
  test('ジュカイン: 進化分だけなら「きのみの数S」、最大ならスキル確率M＋Sの子が上', () => {
    const at = (max: boolean) => compareEvals(form('Sceptile', 'Serious', ['Berry Finding S'], max), form('Sceptile', 'Sassy', ['Skill Trigger M', 'Skill Trigger S'], max));
    expect(at(false)).toBeLessThan(0);
    expect(at(true)).toBeGreaterThan(0);
  });
  test('今のスキルLvやスキルLvアップの有無に関係なく全員が最大で、比べる相手も同じ', () => {
    const a = form('Sceptile', 'Serious', ['Skill Level Up M'], true, 5), b = form('Sceptile', 'Serious', ['Sleep EXP Bonus'], true);
    expect(a.result.skillLevel).toBe(6);
    expect(b.result.skillLevel).toBe(6);
    expect(a.median).toBe(b.median);
    expect(a.power).toBeCloseTo(b.power, 6);
    expect(compareEvals(a, b)).toBe(0);
  });
  test('進化させる子は、進化後のスキルの最大にする', () => {
    const e = compareForm(newIvEntry('Bulbasaur', { evolveTo: 'Venusaur' }), 60, 'Venusaur', true);
    expect(run(e).result.skillLevel).toBe(computeIv(newIvEntry('Venusaur', { skillLevel: 99 }), defaultExpectSettings()).target!.skillLevel);
  });
  test('エナジーに換算しないスキルでも、スキルLvアップMの良さは、全員が最大まで上げるとなくなる', () => {
    expect(skillLvMatters(newIvEntry('Gardevoir', { subSkills: ['Skill Level Up M', null, null, null, null] }))).toBe(true);
    const mk = (max: boolean) => form('Gardevoir', 'Serious', ['Skill Trigger M', 'Skill Level Up M'], max);
    expect(mk(false).skillBy).toBe('effect');
    expect(mk(false).grade).toBe('stop');
    expect(mk(true).skillBy).toBe('count');
    expect(mk(true).grade).toBe('settle');
  });
  test('エナジーに換算しないスキルは、スキルLvアップを持たなければ、上げても判定が変わらない', () => {
    expect(skillLvMatters(newIvEntry('Sceptile'))).toBe(true);
    for (const p of ['Wigglytuff', 'Dragonite']) {
      expect(skillLvMatters(newIvEntry(p))).toBe(false);
      const lo = form(p, 'Sassy', ['Skill Trigger M'], false), hi = form(p, 'Sassy', ['Skill Trigger M'], true);
      expect(hi.result.skillLevel).toBeGreaterThan(lo.result.skillLevel);
      expect([hi.grade, hi.roleOneIn, hi.totalOneIn, hi.topPct]).toEqual([lo.grade, lo.roleOneIn, lo.totalOneIn, lo.topPct]);
    }
  });
});

describe('条件ごとの違い', () => {
  const s = defaultExpectSettings();
  test('好物かどうかをそろえる。すでにそうなら前提は変えない', () => {
    expect(withFavorite(s, 'fire', true)).toBe(s);
    expect(withFavorite(s, 'dragon', false)).toBe(s);
    // 指定なし・選べる島・固定の島・EX のどれでも切り替わり、ほかの前提は残る
    for (const fieldIndex of [-1, 0, 1, 6, 7]) for (const type of ['fire', 'dragon', 'psychic'] as const) for (const fav of [true, false]) {
      const r = withFavorite({ ...s, fieldIndex, fieldBonus: 30 }, type, fav);
      const now = favoriteBerries(r);
      expect(now.includes(type), `${fieldIndex} ${type} ${fav}`).toBe(fav);
      expect(new Set(now).size).toBe(now.length);
      expect(r.fieldBonus).toBe(30);
      if (fieldIndex === 7) expect(r.fieldIndex).toBe(7);
    }
    expect(favExpect(newIvEntry('Noibat', { evolveTo: 'Noivern' }), s, undefined)).toBe(s);
  });
  test('オンバーン: スキルLvと好物で、総エナジーがいちばん多い子が変わる', () => {
    const often = newIvEntry('Noibat', { nature: 'Gentle', subSkills: ['Helping Speed S', 'Skill Trigger M', 'Helping Speed M', 'Skill Trigger S', 'Inventory Up S'] });
    const berry = newIvEntry('Noibat', { nature: 'Rash', subSkills: ['Berry Finding S', 'Sleep EXP Bonus', 'Helping Speed S', 'Skill Trigger S', 'Skill Level Up S'] });
    const at = (lv: number, fav: boolean, max: boolean) => bestAt([often, berry].map((e) => {
      const f = compareForm(e, lv, 'Noivern', max);
      const g = heavySteps(f, favExpect(f, s, fav));
      for (;;) { const r = g.next(); if (r.done) return { id: e.id, ev: evaluate(f, r.value, sel) }; }
    }))!;
    expect(at(60, false, false).id).toBe(berry.id);
    expect(at(60, false, true)).toMatchObject({ id: often.id, close: false });
    expect(at(60, true, false).id).toBe(berry.id);
    expect(sameBest([at(60, false, false), at(60, false, true)])).toBe(false);
    expect(sameBest([at(60, false, true), at(60, false, true)])).toBe(true);
  });
  test('1つの条件だけで決まるときは、その条件を返す', () => {
    const c = (fav: boolean, skillMax: boolean, id: string, close = false) => ({ lv: 60, fav, skillMax, best: { id, grade: 'stop' as const, close } });
    expect(decidedBy([c(true, true, 'a'), c(false, true, 'a'), c(true, false, 'b'), c(false, false, 'b')])).toEqual({ by: 'skillMax', yes: 'a', no: 'b' });
    expect(decidedBy([c(true, true, 'a'), c(false, true, 'b'), c(true, false, 'a'), c(false, false, 'b')])).toEqual({ by: 'fav', yes: 'a', no: 'b' });
    expect(decidedBy([c(true, true, 'a'), c(false, true, 'b'), c(true, false, 'b'), c(false, false, 'b')])).toBeNull();
    expect(decidedBy([c(true, true, 'a', true), c(true, false, 'b')])).toBeNull();
    expect(decidedBy([c(true, true, 'a'), c(false, true, 'a')])).toBeNull();
  });
  test('比べるLvは 50・60・70 と、今見ているLv', () => {
    expect(conditionLevels(60)).toEqual([50, 60, 70]);
    expect(conditionLevels(30)).toEqual([30, 50, 60, 70]);
    expect(bestAt([])).toBeNull();
  });
});

describe('集める食材ごとに分ける', () => {
  const bl = (ingredient: string, subSkills = GOOD, nature = 'Quiet') => newIvEntry('Blissey', { candidate: true, currentLv: 60, targetLv: 60, nature, subSkills, ingredient });
  const rows = (es: IvEntry[]) => es.map((e) => ({ id: e.id, ev: run(e) }));

  test('ハピナスは、AAAが卵、ABBがポテト、ABCがミツの要員になり、それぞれで順位が付く', () => {
    const egg = bl('AAA', MID), eggGood = bl('AAA'), potato = bl('ABB', MID), potatoBad = bl('ABB', BAD, 'Serious'), honey = bl('ABC');
    const gs = carrierGroups(rows([potatoBad, egg, potato, honey, eggGood]), sel)!;
    expect(Object.fromEntries(gs.map((g) => [g.ing, g.list.map((r) => r.id)]))).toEqual({
      potato: [potato.id, potatoBad.id], egg: [eggGood.id, egg.id], honey: [honey.id],
    });
  });
  test('全員が同じ食材の要員か、食材得意でなければ分けない', () => {
    expect(carrierGroups(rows([bl('AAA'), bl('ABA')]), sel)).toBeNull();
    expect(carrierGroups(rows([newIvEntry('Pikachu'), newIvEntry('Raichu')]), sel)).toBeNull();
    expect(carrierGroups([{ ev: run(bl('AAA')) }, { ev: null }], sel)).toBeNull();
  });
  test('要員としての判定は、ほかの食材の珍しさを数えない', () => {
    // ゴローニャAACは、いちばん多いのは大豆だが、キノコの多さが珍しい
    const ev = run(newIvEntry('Golem', { currentLv: 60, targetLv: 60, nature: 'Serious', subSkills: MID, ingredient: 'AAC' }));
    expect(ev.main!.name).toBe('mushroom');
    expect(carrierOf(ev)!.name).toBe('soy');
    const as = asCarrier(ev, 'soy', sel)!;
    expect(as.roleOneIn).toBe(ev.ings.find((x) => x.name === 'soy')!.oneIn);
    expect(as.roleOneIn).toBeLessThan(ev.roleOneIn);
    expect(asCarrier(ev, 'egg', sel)).toBeNull();
  });
  test('総合力が高くても、ポテトの多い子が上になる', () => {
    const strong = bl('AAB', ['Helping Speed M', 'Skill Trigger S', 'Ingredient Finder S', null, null], 'Brave');
    const potato = bl('ABB', ['Sleep EXP Bonus', 'Ingredient Finder S', 'Dream Shard Bonus', null, null], 'Serious');
    const list = rows([strong, potato, bl('AAA')]);
    expect(list[0].ev.grade).toBe('settle');
    expect(list[1].ev.grade).toBe('go');
    const g = carrierGroups(list, sel)!.find((x) => x.ing === 'potato')!;
    expect(g.list.map((r) => [r.id, r.ev.grade])).toEqual([[potato.id, 'go'], [strong.id, 'go']]);
  });
});

describe('別のポケモンの同じ食材の要員', () => {
  test('ほかの系統で、その食材をいちばん多く集める子だけを、進化後・同じLvの多い順に出す', () => {
    const cat = newIvEntry('Sprigatito', { currentLv: 20, ingredient: 'AAA', nature: 'Serious' });
    const whale = newIvEntry('Cetitan', { currentLv: 65, ingredient: 'AAA', nature: 'Quiet', subSkills: GOOD });
    const notPotato = newIvEntry('Cetitan', { ingredient: 'ABB' });
    const sameFamily = newIvEntry('Blissey', { ingredient: 'ABB' });
    const waiting = newIvEntry('Cetitan', { candidate: true });
    const box = boxGathers([cat, whale, notPotato, sameFamily, waiting], 60, defaultExpectSettings());
    expect(rivalsOf(box, pickGroups([newIvEntry('Blissey', { candidate: true })], 60)[0].family, 'potato').map((g) => [g.entry.id, g.form]))
      .toEqual([[whale.id, 'Cetitan'], [cat.id, 'Meowscarada']]);
    // 判定に使う数と同じ
    expect(box[1].counts.potato).toBeCloseTo(run(compareForm(whale, 60, null)).ings.find((x) => x.name === 'potato')!.count, 6);
  });
});
