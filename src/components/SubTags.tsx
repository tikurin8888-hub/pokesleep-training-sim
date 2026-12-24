import { SUBSKILL_SHORT } from '../data/expectLabels';
import { SUBSKILL_LEVELS, SUBSKILL_LIST } from '../lib/expect';

/** サブスキルの札。lv で開いていないものは薄くする（openOnly なら出さない） */
export function SubTags({ subSkills, lv, openOnly }: { subSkills: (string | null)[]; lv: number; openOnly?: boolean }) {
  return (
    <span className="iv-subs">
      {SUBSKILL_LEVELS.map((open, i) => {
        const k = subSkills[i];
        if (!k || (openOnly && lv < open)) return null;
        const color = SUBSKILL_LIST.find((x) => x.key === k)?.color ?? 'white';
        return <span key={open} className={'sub-tag sub-' + color + (lv < open ? ' locked' : '')} title={`Lv${open}`}>{SUBSKILL_SHORT[k] ?? k}</span>;
      })}
    </span>
  );
}
