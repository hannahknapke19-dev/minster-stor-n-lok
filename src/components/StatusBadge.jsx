const LABELS = { paid: "Paid", due: "Due now", overdue: "Past due", upcoming: "Upcoming", info: "" };

export default function StatusBadge({ status, children }) {
  return <span className={`badge ${status}`}>{children ?? LABELS[status]}</span>;
}
