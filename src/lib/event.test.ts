import { describe, expect, test } from 'vitest';
import { defaultEventPlan, defaultExpectSettings, newIvEntry, type WeekEvent } from '../model';
import { buildIv, skillLevelOf, strengthOf } from './expect';
import { activeEvent, eventOf, eventText, readEvents } from './event';
import { teamDaily } from './swap';
import bundled from '../vendor/nitoyon/data/event.json';

const list = readEvents(bundled);
const st = defaultExpectSettings();
const iv = (pokemon: string, skillLevel = 3) => buildIv(newIvEntry(pokemon, { currentLv: 50, targetLv: 50, skillLevel }));
const boost: WeekEvent = { target: {}, effects: { skillTrigger: 1.25, skillLevel: 1 } };

describe('イベントの一覧', () => {
  test('入れてあるデータは、終わりが始まりより前のもの以外は全部読める', () => {
    const names = bundled.bonus.filter((e) => e.start < e.end).map((e) => e.name);
    expect(list.map((e) => e.name)).toEqual(names);
  });
  test('4時の切り替わりで、開催中のイベントが変わる', () => {
    expect(activeEvent(list, new Date('2026-12-28T03:59:00'))?.name).toBe('holiday 2026');
    const now = activeEvent(list, new Date('2026-12-28T04:00:00'))!;
    expect(eventText(now)).toBe('全員 スキル確率1.25倍・スキルLv+1');
    expect(activeEvent(list, new Date('2027-01-20T04:00:00'))).toBeUndefined();
  });
  test('形の合わないイベントは捨てる', () => {
    const ok = { name: 'a', start: '2026-01-01T04:00:00', end: '2026-01-08T04:00:00', target: { type: 'fire' }, effects: { dish: 1.5 } };
    expect(readEvents({ bonus: [ok, { ...ok, target: { type: 'x' } }, { ...ok, effects: null }, { ...ok, end: '?' }, 3] })).toEqual([{ ...ok, target: { type: ['fire'] } }]);
    expect(readEvents('x')).toEqual([]);
  });
  test('自動・手動・なし', () => {
    const active = activeEvent(list, new Date('2026-12-28T12:00:00'));
    expect(eventOf(defaultEventPlan(), active)?.effects.skillLevel).toBe(1);
    expect(eventOf(defaultEventPlan(), undefined)).toBeUndefined();
    expect(eventOf({ ...defaultEventPlan(), mode: 'off' }, active)).toBeUndefined();
    expect(eventText(eventOf({ ...defaultEventPlan(), mode: 'manual', target: 'Skills', ingredient: 1, dish: 1.5 }, active)!)).toBe('スキルとくい スキル確率1.25倍・食材+1個、全員 料理のエナジー1.5倍');
  });
});

describe('イベントのバフを計算に入れる', () => {
  test('スキル確率とスキルLvが上がり、対象でない子は変わらない', () => {
    const raichu = iv('Raichu');
    const base = strengthOf(raichu, st);
    const up = strengthOf(raichu, { ...st, event: { target: {}, effects: { skillTrigger: 1.25 } } });
    expect(up.skillCount / base.skillCount).toBeGreaterThan(1.1);
    expect(up.skillCount / base.skillCount).toBeLessThanOrEqual(1.2501);
    expect(skillLevelOf(raichu, { ...st, event: boost })).toBe(4);
    expect(strengthOf(raichu, { ...st, event: { ...boost, target: { type: ['ice'] } } }).totalStrength).toBeCloseTo(base.totalStrength);
  });
  test('げんき回復の量も、上がったスキルLvで計算する', () => {
    // スキルLvだけ+1のイベントは、スキルLvが1つ高い子と同じ結果になる
    const lvUp = { ...st, event: { target: { type: ['fairy'] }, effects: { skillLevel: 1 } } as WeekEvent };
    const energy = (healer: number, s: typeof st) => teamDaily([iv('Sylveon', healer), iv('Raichu'), iv('Blastoise')], s)[1].energy;
    expect(energy(3, lvUp)).toBeCloseTo(energy(4, st));
    expect(energy(3, lvUp)).toBeGreaterThan(energy(3, st));
  });
});
