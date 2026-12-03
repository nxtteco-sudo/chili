import Link from "next/link";
import type { ReactNode } from "react";
import { Camera, ChevronRight } from "lucide-react";
import { deletePhotoLog } from "@/app/actions";
import { describeActivity, describePurchase, describeReading } from "@/lib/describe";
import { formatTime } from "@/lib/dates";
import { CATEGORY_LABEL } from "@/lib/labels";
import type { Activity, PhotoLog, Problem, Product, Purchase, Reading } from "@/lib/types";
import { DeleteButton } from "./form-ui";
import { TypeIcon } from "./ui";

// One line per record, used by Home, Timeline and the product pages.

function Row({ href, icon, title, detail, right }: { href?: string; icon: ReactNode; title: ReactNode; detail: ReactNode; right: ReactNode }) {
  const inner = (
    <>
      {icon}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 truncate text-[12px] font-medium">{title}</div>
        <p className="truncate text-[11px] text-ink-2">{detail}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1 text-right">{right}</div>
    </>
  );
  const cls = "group flex items-center gap-3 px-5 py-4 md:px-6 transition-colors";
  return href ? (
    <Link href={href} className={`${cls} hover:bg-surface-2`}>
      {inner}
      <ChevronRight className="size-4 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100 max-md:hidden" />
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

const When = ({ children }: { children: ReactNode }) => <span className="tabular text-[11px] text-ink-2">{children}</span>;

export function ActivityRow({ activity, products, dateLabel }: { activity: Activity; products: Product[]; dateLabel?: string }) {
  const { title, detail } = describeActivity(activity, products);
  return (
    <Row
      href={`/entries/${activity.id}`}
      icon={<TypeIcon type={activity.type} />}
      title={
        <>
          <span className="truncate">{title}</span>
          {activity.photos.length > 0 && <Camera className="size-3.5 shrink-0 text-muted" aria-label="Has photos" />}
        </>
      }
      detail={detail}
      right={<When>{dateLabel ?? formatTime(activity.occurredAt)}</When>}
    />
  );
}

export function ReadingRow({ reading, dateLabel }: { reading: Reading; dateLabel?: string }) {
  const { title, detail } = describeReading(reading);
  return (
    <Row
      href={`/readings/${reading.id}`}
      icon={<TypeIcon type={reading.kind} />}
      title={<span className="truncate">{title}</span>}
      detail={detail}
      right={<When>{dateLabel ?? formatTime(reading.occurredAt)}</When>}
    />
  );
}

export function PurchaseRow({ purchase, products, dateLabel }: { purchase: Purchase; products: Product[]; dateLabel?: string }) {
  const product = products.find((p) => p.id === purchase.productId);
  return (
    <Row
      href={`/supplies/${purchase.productId}`}
      icon={<TypeIcon type="supply" />}
      title={<span className="truncate">Bought {describePurchase(purchase, products)}</span>}
      detail={product ? CATEGORY_LABEL[product.category] : "Main Supplies"}
      right={<When>{dateLabel ?? purchase.occurredAt.slice(0, 10)}</When>}
    />
  );
}

export function ProblemRow({ problem, dateLabel }: { problem: Problem; dateLabel?: string }) {
  return (
    <Row
      href={`/problems/${problem.id}`}
      icon={
        problem.photos[0]?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={problem.photos[0].url} alt="" loading="lazy" className="size-10 shrink-0 rounded-xl object-cover" />
        ) : (
          <TypeIcon type="problem" />
        )
      }
      title={<span className="truncate">{problem.title}</span>}
      detail={problem.solution ? `Solution: ${problem.solution}` : "No solution written yet"}
      right={dateLabel && <When>{dateLabel}</When>}
    />
  );
}

export function PhotoLogRow({ photo }: { photo: PhotoLog }) {
  return (
    <Row
      icon={
        <a href={`/photos/${photo.photoId}`} target="_blank" rel="noreferrer" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/photos/${photo.photoId}`} alt={photo.caption ?? "Photo"} loading="lazy" className="size-10 rounded-xl object-cover" />
        </a>
      }
      title={<span className="truncate">{photo.caption || "Photo"}</span>}
      detail="Sent from Telegram (old photo log)"
      right={
        <>
          <When>{formatTime(photo.occurredAt)}</When>
          <DeleteButton action={deletePhotoLog} fields={{ id: photo.id }} label="" confirmText="Delete this photo?" className="px-3" />
        </>
      }
    />
  );
}
