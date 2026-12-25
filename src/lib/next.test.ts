import { describe, expect, it } from 'vitest';
import { emptyData, newIvEntry, type AppData } from '../model';
import { compute, sendIvToTraining } from './compute';
import { computeIv } from './expect';
import { goalLv, nextRows } from './next';

const raichu = newIvEntry('Raichu', { id: 'r', currentLv: 30, targetLv: 50 });
const larvitar = newIvEntry('Larvitar', { id: 'l', currentLv: 28, targetLv: 60, evolveTo: 'Tyranitar' });
const done = newIvEntry('Blastoise', { id: 'b', currentLv: 60, targetLv: 60 });
const picking = newIvEntry('Raichu', { id: 'c', currentLv: 10, targetLv: 50, candidate: true });
const d: AppData = { ...emptyData(), ivEntries: [raichu, larvitar, done, picking] };

describe('次に育てるならこの子', () => {
  it('育てるLvは、目標Lvか次の節目。上げる先がなければ出さない', () => {
    expect([goalLv(raichu, 'target'), goalLv(raichu, 'step'), goalLv(larvitar, 'step')]).toEqual([50, 50, 30]);
    expect([goalLv(done, 'target'), goalLv(done, 'step')]).toEqual([null, 70]);
    expect(goalLv({ ...done, currentLv: 70, targetLv: 70 }, 'step')).toBeNull();
  });

  it('厳選中の子と目標に着いた子は出ず、伸びとアメは期待値・育成リストと同じ', () => {
    const rows = nextRows(d, 'target', 'normal', 'candy');
    expect(rows.map((r) => r.entry.id).sort()).toEqual(['l', 'r']);
    const r = rows.find((x) => x.entry.id === 'l')!;
    const ex = computeIv(larvitar, d.expect);
    expect(r.gain).toBeCloseTo(ex.target!.total - ex.current!.total);
    const plan = compute(sendIvToTraining(d, larvitar)).rows[0].candy;
    expect([r.candy, r.shards]).toEqual([plan.candy, plan.shards]);
    expect(plan.evoCandy).toBe(140);
  });

  it('選んだものさしの順に並び、手持ちアメを引いた不足も出す', () => {
    const own = sendIvToTraining(d, raichu, { ownCandy: 100, method: 'boost' });
    for (const [sort, key] of [['candy', 'perCandy'], ['shards', 'perShards'], ['gain', 'gain']] as const) {
      const v = nextRows(own, 'target', 'normal', sort).map((r) => r[key]);
      expect(v).toEqual([...v].sort((a, b) => b - a));
    }
    const r = nextRows(own, 'target', 'normal', 'candy').find((x) => x.entry.id === 'r')!;
    expect(r.inTraining).toBe(true);
    expect(r.short).toBe(r.candy - 100);
    // 育て方は、育成リストの設定ではなく、選んだものにそろえる
    expect(r.candy).toBe(nextRows(d, 'target', 'normal', 'candy').find((x) => x.entry.id === 'r')!.candy);
  });
});
