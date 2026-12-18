import { Link } from "react-router";
import type { Availability, EventItem } from "../api/types";
import { AVAILABILITY_LABEL } from "../lib/availability";
import { HINT } from "../lib/button-hints";
import { formatRange } from "../lib/datetime";
import { Tooltip } from "./Tooltip";

const BADGE_STYLE: Record<Availability, string> = {
  OPEN: "bg-emerald-100 text-emerald-800 ring-emerald-300",
  FEW_LEFT: "bg-amber-100 text-amber-900 ring-amber-300",
  FULL: "bg-rose-100 text-rose-800 ring-rose-300",
  CLOSED: "bg-slate-200 text-slate-700 ring-slate-300",
  ONGOING: "bg-sky-100 text-sky-800 ring-sky-300",
  ENDED: "bg-slate-100 text-slate-600 ring-slate-300",
  CANCELED: "bg-slate-800 text-white ring-slate-800",
};

/** 受付の状態の札。色だけでなく文字でも示す(画面設計 4章) */
export function AvailabilityBadge({ value, status }: { value: Availability; status?: EventItem["status"] }) {
  if (status === "DRAFT")
    return <span className="rounded px-2 py-0.5 text-xs font-bold ring-1 bg-white text-slate-700 ring-slate-400">下書き</span>;
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-bold ring-1 ${BADGE_STYLE[value]}`}>
      {AVAILABILITY_LABEL[value]}
    </span>
  );
}

/** イベントの表示(S-3、S-6、S-7、S-11 で共通。画面設計 5章) */
export function EventCard({
  event,
  onTagClick,
  actions,
}: {
  event: EventItem;
  onTagClick?: (tag: string) => void;
  actions?: React.ReactNode;
}) {
  const seats =
    event.remainingSeats > 0
      ? `残り ${event.remainingSeats} / ${event.capacity} 席`
      : `0 / ${event.capacity} 席`;
  return (
    <article className="card p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium text-slate-700">{formatRange(event.startsAt, event.endsAt)}</span>
        <AvailabilityBadge value={event.availability} status={event.status} />
        <span className="text-slate-500">{seats}</span>
      </div>
      <h3 className="mt-2 text-lg font-bold">
        <Link to={`/events/${event.id}`} className="hover:text-indigo-700 hover:underline">
          {event.title}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        {event.category.name} ・ {event.format === "VENUE" ? "会場" : "オンライン"} ・ 主催：
        <Link to={`/users/${event.organizer.id}`} className="hover:underline">
          {event.organizer.displayName}
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {event.tags.map((t) =>
          onTagClick ? (
            <Tooltip key={t} text={HINT.tag} align="start">
              <button
                type="button"
                onClick={() => onTagClick(t)}
                aria-label={`タグ ${t} で絞り込む`}
                className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800 hover:bg-indigo-100"
              >
                #{t}
              </button>
            </Tooltip>
          ) : (
            <span key={t} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">
              #{t}
            </span>
          ),
        )}
        <span className="ml-auto text-sm font-medium">
          {event.isOrganizer ? (
            <span className="text-violet-700">★ 主催</span>
          ) : event.isRegistered ? (
            <span className="text-emerald-700">✓ 申し込み済み</span>
          ) : null}
        </span>
      </div>
      {actions && <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">{actions}</div>}
    </article>
  );
}
