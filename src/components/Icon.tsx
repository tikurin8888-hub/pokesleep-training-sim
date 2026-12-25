const PATHS = {
  pick: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21M7.8 10.6l2 2 3.4-4" /></>,
  box: <><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>,
  cook: <><path d="M4 11h16v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM2 11h20" /><path d="M9 7.5c-1.2-1.2 1.2-2.3 0-3.5M14.5 7.5c-1.2-1.2 1.2-2.3 0-3.5" /></>,
  training: <path d="M5 20h14M8 20v-4h8v4M12 16V4M8 8l4-4 4 4" />,
  data: <><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v12c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3 3 7 3s7-1.3 7-3" /></>,
  camera: <><path d="M4 8h4l2-3h4l2 3h4v11H4z" /><circle cx="12" cy="13" r="3.5" /></>,
  import: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  check: <path d="M5 12l5 5 9-10" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16z" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V4H4v12h4" /></>,
  paste: <><path d="M9 5H5v15h14V5h-4" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M12 10v6M9.5 13.5L12 16l2.5-2.5" /></>,
  trash: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  prev: <path d="M15 6l-6 6 6 6" />,
  next: <path d="M9 6l6 6-6 6" />,
  top: <path d="M5 4h14M6 15l6-6 6 6M12 9v11" />,
};
export type IconName = keyof typeof PATHS;

/** 線画アイコン（文字色で描く） */
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="ico" aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{PATHS[name]}</svg>
  );
}
