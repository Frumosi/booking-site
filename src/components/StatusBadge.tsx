import type { BookingStatus } from "@/lib/booking/types";
import styles from "./booking.module.css";

const LABELS: Record<BookingStatus, string> = {
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return <span className={`${styles.badge} ${styles[`badge_${status}`]}`}>{LABELS[status]}</span>;
}
