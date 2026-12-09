import { VendorExecutionIcon, type VendorExecutionIconName } from "./VendorExecutionIcon";

interface VendorSummary { total: number; inProgress: number; acknowledged: number; scheduled: number }
const cards: Array<{ key: keyof VendorSummary; label: string; icon: VendorExecutionIconName }> = [
  { key: "total", label: "Total Works", icon: "layers" },
  { key: "inProgress", label: "In Progress", icon: "clock" },
  { key: "acknowledged", label: "Acknowledged", icon: "check" },
  { key: "scheduled", label: "Scheduled", icon: "calendar" }
];

export function VendorExecutionSummary({ summary, loading = false, unavailable = false }: { summary?: VendorSummary; loading?: boolean; unavailable?: boolean }) {
  return <dl className="vendor-reference__summary" aria-label="Work summary" aria-busy={loading || undefined}>
    {cards.map(card => <div key={card.key} className={`vendor-reference__metric vendor-reference__metric--${card.key}`}>
      <dt><span className="vendor-reference__metric-icon"><VendorExecutionIcon name={card.icon} /></span>{card.label}</dt><dd>{loading ? <span className="vendor-reference__metric-state">Loading…</span> : unavailable || !summary ? <span className="vendor-reference__metric-state">Unavailable</span> : summary[card.key]}</dd>
    </div>)}
  </dl>;
}
