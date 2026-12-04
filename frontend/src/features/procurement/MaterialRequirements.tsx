import type { VendorMaterialRequirement } from "../../../../shared/knowledge/materialConfigurationEngine";

export function MaterialRequirements({ items, issues = [] }: {
  items?: readonly VendorMaterialRequirement[];
  issues?: readonly string[];
}) {
  if (!items?.length && !issues.length) return null;
  return <details className="ui-expansion-panel [overflow-wrap:anywhere]">
    <summary className="ui-expansion-trigger">Material requirements</summary>
    {items?.length ? <ul>
      {items.map((item, index) => <li key={index}>
        <strong>{item.description}</strong> · {item.requiredQuantity} {item.materialUnit}
        {item.orderPacks === null ? null : <> · Order {item.orderPacks} {item.orderPacks === "1" ? "pack" : "packs"}</>}
        {item.packSize ? <> ({item.packSize})</> : null}
        {item.brandName || item.materialTypeName ? <div>{[item.brandName, item.materialTypeName].filter(Boolean).join(" · ")}</div> : null}
        {item.specification?.length ? <dl>{item.specification.map((field, fieldIndex) => <div key={fieldIndex}>
          <dt>{field.label}</dt><dd>{[field.value, field.unit].filter(Boolean).join(" ")}</dd>
        </div>)}</dl> : null}
        {item.verificationBeforeDelivery ? <div>Verify before delivery</div> : null}
        {item.verificationAfterDelivery ? <div>Verify after delivery</div> : null}
      </li>)}
    </ul> : null}
    {issues.map(issue => <p key={issue}>{issue}</p>)}
  </details>;
}
