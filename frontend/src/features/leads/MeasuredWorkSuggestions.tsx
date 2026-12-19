import type { RoomMeasurements } from "../../../../shared/estimation/roomMeasurements";
import { Button } from "../../components/ui/Button";
import type { ConfiguredEstimateRoom } from "./configuredEstimate";
import type { MissingItemDraft } from "./EstimateItemReviewPanel";
import type { PlanWork } from "./planWorkSuggestions";
import "./measuredWorkSuggestions.css";

interface Props {
  room: ConfiguredEstimateRoom & RoomMeasurements;
  work: PlanWork[];
  onRequest: (draft: MissingItemDraft) => void;
  disabled: boolean;
}

export function MeasuredWorkSuggestions({ room, work, onRequest, disabled }: Props) {
  if (!work.length) return null;
  return <details className="measured-work">
    <summary>Other measured work · {room.label}</summary>
    <p>These suggestions are outside the estimate total. Review the quantity before sending a request.</p>
    <ul>
      {work.map(({ basis, name, category, quantity, unit }) => <li key={basis}>
        <span>{name}</span>
        <strong>{quantity.toLocaleString("en-IN", { maximumFractionDigits: 3 })} {unit}</strong>
        <Button type="button" variant="secondary" size="compact" disabled={disabled}
          aria-label={"Draft request for " + name + " in " + room.label}
          onClick={() => onRequest({ roomId: room.id, category, description: name, query: name, quantity, unit })}>
          Draft request
        </Button>
      </li>)}
    </ul>
  </details>;
}
