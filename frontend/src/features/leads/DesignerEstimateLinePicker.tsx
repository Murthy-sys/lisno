import { useMemo, useState } from "react";
import { Select } from "../../components/ui/Field";
import { configuredLineCanInclude, createConfiguredLine, type ConfiguredLineDraft } from "./configuredEstimate";
import type { EstimationCatalogue } from "./estimationCatalogueApi";
import type { RecommendedLineTarget } from "./roomRecommendations";

type Room = Parameters<typeof createConfiguredLine>[1];

export function DesignerEstimateLinePicker({ catalogue, rooms, lines, disabled, onAdd }: {
  catalogue: EstimationCatalogue;
  rooms: readonly (Room & { label: string })[];
  lines: readonly ConfiguredLineDraft[];
  disabled: boolean;
  onAdd: (target: RecommendedLineTarget, roomId: string, key: string) => void;
}) {
  const [selection, setSelection] = useState({ roomId: "", basketId: "", subBasketId: "", mainLineId: "" });
  const room = rooms.find(candidate => candidate.id === (selection.roomId || (rooms.length === 1 ? rooms[0].id : "")));
  const baskets = useMemo(() => {
    if (!room) return [];
    const includedKeys = new Set(lines.filter(line => line.included).map(line => line.key));
    return catalogue.items.flatMap(basket => {
      const subBaskets = basket.subBaskets.flatMap(subBasket => {
        const mainLines = subBasket.mainLines.flatMap(mainLine => {
          const target = { mainLineId: mainLine.mainLineId, basketId: basket.id, subBasketId: subBasket.id };
          const line = createConfiguredLine(catalogue, room, target);
          return line && configuredLineCanInclude(line) && !includedKeys.has(line.key) ? [{ mainLine, target, key: line.key }] : [];
        });
        return mainLines.length ? [{ ...subBasket, mainLines }] : [];
      });
      return subBaskets.length ? [{ ...basket, subBaskets }] : [];
    });
  }, [catalogue, lines, room]);
  const basket = baskets.find(item => item.id === selection.basketId);
  const subBasket = basket?.subBaskets.find(item => item.id === selection.subBasketId);
  const selected = subBasket?.mainLines.find(item => item.mainLine.mainLineId === selection.mainLineId);

  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="grid gap-1">Room
        <Select value={room?.id ?? ""} disabled={disabled || !rooms.length} onChange={event => setSelection({ roomId: event.target.value, basketId: "", subBasketId: "", mainLineId: "" })}>
          <option value="">Select room</option>
          {rooms.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Select>
      </label>
      <label className="grid gap-1">Main Basket
        <Select value={basket?.id ?? ""} disabled={disabled || !baskets.length} onChange={event => setSelection(current => ({ ...current, basketId: event.target.value, subBasketId: "", mainLineId: "" }))}>
          <option value="">Select Main Basket</option>
          {baskets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </label>
      <label className="grid gap-1">Sub Basket
        <Select value={subBasket?.id ?? ""} disabled={disabled || !basket} onChange={event => setSelection(current => ({ ...current, subBasketId: event.target.value, mainLineId: "" }))}>
          <option value="">Select Sub Basket</option>
          {basket?.subBaskets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
      </label>
      <label className="grid gap-1">Main Line
        <Select value={selected?.mainLine.mainLineId ?? ""} disabled={disabled || !subBasket} onChange={event => setSelection(current => ({ ...current, mainLineId: event.target.value }))}>
          <option value="">Select Main Line</option>
          {subBasket?.mainLines.map(({ mainLine }) => <option key={mainLine.mainLineId} value={mainLine.mainLineId}>{mainLine.name}</option>)}
        </Select>
      </label>
    </div>
    {!rooms.length || room && !baskets.length ? <p role="status">{rooms.length ? "No additional configured items are available for this room." : "No estimate rooms are available."}</p> : null}
    <button type="button" className="button button--secondary" disabled={disabled || !selected} onClick={() => {
      if (selected && room) onAdd(selected.target, room.id, selected.key);
    }}>Add item</button>
  </div>;
}
