import type { InquiryStatus } from "../api/types";
import { INQUIRY_STATUS_LABEL } from "../schemas/communication";

const STATUS_CLASS: Record<InquiryStatus, string> = {
  OPEN: "bg-red-100 text-red-800",
  IN_PROGRESS: "bg-amber-100 text-amber-900",
  CLOSED: "bg-slate-100 text-slate-700",
};

/** 問い合わせの状態の札。色だけでなく文字でも示す(画面設計 4章) */
export function InquiryStatusBadge({ status }: { status: InquiryStatus }) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${STATUS_CLASS[status]}`}>{INQUIRY_STATUS_LABEL[status]}</span>;
}
