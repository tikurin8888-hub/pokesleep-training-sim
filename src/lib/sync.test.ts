import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyData, newEntry, newIvEntry, type AppData } from '../model';
import { createSync, sameContent, type SyncMeta } from './sync';

/** 本物の代わりのクラウド。online=false の間は保存に失敗し、届く知らせも止まる */
class Cloud {
  doc: AppData | null = null;
  devices: Device[] = [];
  async save(d: AppData, expected: number | null, from: Device) {
    await Promise.resolve();
    if (!from.online) throw new Error('unavailable');
    if ((this.doc?.updatedAt ?? null) !== expected) return false;
    this.doc = structuredClone(d);
    this.devices.forEach((x) => x.receive());
    if (from.loseReply) throw new Error('deadline-exceeded');
    return true;
  }
}

class Device {
  data: AppData;
  meta: SyncMeta | null = null;
  state = '';
  replaced: { data: AppData; edited: boolean }[] = [];
  online = true;
  loseReply = false;
  engine: ReturnType<typeof createSync> | null = null;
  private cloud: Cloud;
  constructor(cloud: Cloud, data = emptyData()) { this.cloud = cloud; this.data = data; cloud.devices.push(this); }
  /** アプリを開く（まだクラウドのデータは届いていない） */
  open() {
    this.engine = createSync({
      get: () => this.data, replace: (d) => { this.data = d; },
      save: (d, expected) => this.cloud.save(d, expected, this),
      loadMeta: () => this.meta, storeMeta: (m) => { this.meta = m; },
      onState: (s) => { this.state = s; },
      onReplaced: (data, edited) => { this.replaced.push({ data, edited }); },
    });
  }
  close() { this.engine?.stop(); this.engine = null; }
  receive() { if (this.online) this.engine?.onRemote(this.cloud.doc && structuredClone(this.cloud.doc)); }
  memo(text: string) {
    vi.advanceTimersByTime(1);
    this.data = { ...this.data, entries: [{ ...newEntry('Pikachu'), id: 'a', memo: text }], updatedAt: Date.now() };
    this.engine?.changed();
  }
  get text() { return this.data.entries[0]?.memo; }
}
const settle = () => vi.advanceTimersByTimeAsync(3000);

describe('クラウド同期', () => {
  beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
  afterEach(() => { vi.useRealTimers(); });

  /** スマホとPCがそろった状態から、PCを閉じてスマホで更新する */
  async function stalePc() {
    const cloud = new Cloud();
    const phone = new Device(cloud); const pc = new Device(cloud);
    phone.open(); phone.receive(); phone.memo('初め'); await settle();
    pc.open(); pc.receive(); await settle();
    expect(pc.text).toBe('初め');
    pc.close();
    phone.memo('スマホで更新'); await settle();
    return { cloud, phone, pc };
  }

  it('古いデータのPCで、同期前に中身を変えてもクラウドを上書きしない。変更は控えに残る', async () => {
    const { cloud, phone, pc } = await stalePc();
    pc.open(); pc.memo('PCの変更'); await settle();
    expect(cloud.doc?.entries[0].memo).toBe('スマホで更新');
    pc.receive(); await settle();
    expect([cloud.doc?.entries[0].memo, pc.text, phone.text]).toEqual(['スマホで更新', 'スマホで更新', 'スマホで更新']);
    expect(pc.replaced.map((x) => [x.data.entries[0].memo, x.edited])).toEqual([['PCの変更', true]]);
  });

  it('古いだけのPCは、控えも知らせもなく新しいデータに切り替わり、そのあとの変更は届く', async () => {
    const { cloud, phone, pc } = await stalePc();
    pc.open(); pc.receive(); await settle();
    expect(pc.text).toBe('スマホで更新');
    expect(pc.replaced).toEqual([]);
    pc.memo('PCの続き'); await settle();
    expect([cloud.doc?.entries[0].memo, phone.text, pc.state]).toEqual(['PCの続き', 'PCの続き', 'synced']);
  });

  it('保存を待つ間にほかの端末が保存しても、古い内容で上書きしない', async () => {
    const { cloud, phone, pc } = await stalePc();
    pc.open(); pc.receive(); await settle();
    pc.online = false; phone.memo('スマホが先'); await settle();
    pc.online = true; pc.memo('PCが後'); await settle();
    expect(cloud.doc?.entries[0].memo).toBe('スマホが先');
    pc.receive(); await settle();
    expect(pc.text).toBe('スマホが先');
    expect(pc.replaced[0].edited).toBe(true);
  });

  it('圏外での変更は、ほかの端末が変えていなければ、次に開いたときに届く', async () => {
    const { cloud, phone } = await stalePc();
    phone.online = false; phone.memo('圏外で変更'); await settle();
    expect(phone.state).toBe('error');
    phone.close(); phone.online = true;
    phone.open(); phone.receive(); await settle();
    expect(cloud.doc?.entries[0].memo).toBe('圏外で変更');
    expect(phone.replaced).toEqual([]);
  });

  it('保存できたのに返事が届かなくても、自分の変更として続きを送る', async () => {
    const { cloud, phone } = await stalePc();
    phone.loseReply = true; phone.memo('1回目'); await vi.advanceTimersByTimeAsync(1300);
    phone.loseReply = false; phone.memo('2回目'); await settle();
    expect(cloud.doc?.entries[0].memo).toBe('2回目');
    expect(phone.replaced).toEqual([]);
  });

  it('新しい端末でログインすると、クラウドのデータが入る', async () => {
    const { cloud } = await stalePc();
    const tablet = new Device(cloud); tablet.open(); tablet.receive(); await settle();
    expect(tablet.text).toBe('スマホで更新');
    expect(tablet.replaced).toEqual([]);
  });

  it('同期の記録がない端末: 古いデータは知らせずに控えだけ残し、新しいデータは知らせる', async () => {
    const { cloud } = await stalePc();
    const old = new Device(cloud, { ...emptyData(), entries: [newEntry('Eevee')], updatedAt: 5 });
    old.open(); old.receive(); await settle();
    expect(old.replaced.map((x) => x.edited)).toEqual([false]);
    const newer = new Device(cloud, { ...emptyData(), entries: [newEntry('Eevee')], updatedAt: Date.now() + 5 });
    newer.open(); newer.receive(); await settle();
    expect(newer.replaced.map((x) => x.edited)).toEqual([true]);
    expect(cloud.doc?.entries[0].memo).toBe('スマホで更新');
  });

  it('開いているポケモンだけの違いは、中身の変更とみなさない', () => {
    const iv = newIvEntry('Eevee');
    const d = { ...emptyData(), ivEntries: [iv] };
    expect(sameContent(d, { ...d, ivEntries: [{ ...iv, collapsed: true }], updatedAt: 9 })).toBe(true);
    expect(sameContent(d, { ...d, ivEntries: [{ ...iv, currentLv: 11 }] })).toBe(false);
  });

  it('端末のデータだけが消えていたら、空のデータを送らず、クラウドから戻す', async () => {
    const cloud = new Cloud();
    const phone = new Device(cloud);
    phone.open(); phone.receive(); phone.memo('大事なデータ'); await settle();
    phone.close();
    phone.data = emptyData(); // 同期の記録は残っているが、本体が読めなかった
    phone.open(); phone.receive(); await settle();
    expect(phone.text).toBe('大事なデータ');
    expect(cloud.doc?.entries[0].memo).toBe('大事なデータ');
  });
});
