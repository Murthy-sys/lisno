import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { SavedMaterialSpecifications, type MaterialSpecificationDataSource } from "./KnowledgeMaterialSpecifications";
import { MATERIAL_VERIFICATION_ROLE_LABELS, type MaterialUnitOption } from "../../../../shared/knowledge/materialDetails";
import type { MaterialDetailsDataSource } from "./KnowledgeMaterialDetails";
import type { KnowledgeMaterialItem, KnowledgeMaterialOption } from "./knowledgeTypes";

interface Props {
  readonly items: readonly KnowledgeMaterialItem[];
  readonly brands: readonly KnowledgeMaterialOption[];
  readonly types: readonly KnowledgeMaterialOption[];
  readonly showPrices: boolean;
  readonly editable: boolean;
  readonly busy: boolean;
  readonly specifications?: MaterialSpecificationDataSource;
  readonly detailsSource?: MaterialDetailsDataSource;
  readonly units?: readonly MaterialUnitOption[];
  readonly categories?: readonly KnowledgeMaterialOption[];
  readonly renderItemSettings?: (item: KnowledgeMaterialItem) => ReactNode;
  readonly onAddVariant: (id: string) => void;
  readonly onEdit: (id: string) => void;
  readonly onRemove: (id: string) => void;
}

const leadTimes = { under_1_day: "<1 day", under_3_days: "<3 days", under_7_days: "<7 days", "15_days": "15 days" };
const yesNo = (value: boolean | undefined) => value === undefined ? "Not set" : value ? "Yes" : "No";
const price = (paise: number | undefined) => paise === undefined ? "Not set" : `₹${Math.floor(paise / 100).toLocaleString("en-IN")}.${String(paise % 100).padStart(2, "0")}`;
const requiredFields = ["description", "brandId", "packSize", "minimumOrderQuantity", "materialTypeId", "leadTime", "verificationBeforeDelivery", "verificationAfterDelivery", "stockCheckRequired"] as const;

export function KnowledgeMaterialItemsTable({ items, brands, types, showPrices, editable, busy, specifications, detailsSource, units, categories, renderItemSettings, onAddVariant, onEdit, onRemove }: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const label = (options: readonly KnowledgeMaterialOption[], id: string | undefined, name: string) => id === undefined ? "Not set" : options.find(option => option.id === id)?.name ?? `${name} unavailable`;
  return <section className="knowledge-material-saved" aria-label="Saved material items">
    <div className="knowledge-section-heading"><div><h3>Saved items</h3><p>{items.length} {items.length === 1 ? "item" : "items"}</p></div></div>
    {!items.length ? <p>No material items added yet.</p> : <div className="knowledge-material-table-scroll" role="region" aria-label="Saved material items table" tabIndex={0}>
      <table className="knowledge-table knowledge-material-table" aria-label="Saved material items">
        <thead><tr><th scope="col">Description</th><th scope="col">Brand</th><th scope="col">Material type</th><th scope="col">Pack size</th><th scope="col">MOQ</th>{showPrices && <th scope="col">Price per pack before GST</th>}<th scope="col">Actions</th></tr></thead>
        {items.map((item, index) => {
          const name = item.description || `Item ${index + 1}`;
          const actionName = `${name} (${index + 1})`;
          const open = expanded.has(item.id);
          const detailsId = `material-details-${encodeURIComponent(item.id)}`;
          const incomplete = requiredFields.some(field => item[field] === undefined && !(field === "leadTime" && item.details?.leadTimeDays !== undefined));
          return <tbody key={item.id} className="ui-expansion-panel"><tr>
            <th scope="row"><span>{name}</span>{incomplete ? <span className="knowledge-material-incomplete">Incomplete</span> : null}</th>
            <td>{label(brands, item.brandId, "Brand")}</td><td>{label(types, item.materialTypeId, "Material type")}</td>
            <td>{item.packSize ?? "Not set"}</td><td>{item.minimumOrderQuantity ?? "Not set"}</td>{showPrices && <td className="knowledge-material-money">{price(item.pricePaise)}</td>}
            <td><div className="knowledge-material-actions">
              <Button variant="quiet" size="compact" className="ui-expansion-trigger" aria-expanded={open} aria-controls={detailsId} aria-label={`Details for ${actionName}`} onClick={() => setExpanded(current => {
                const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next;
              })}>Details</Button>
              {editable ? <><Button variant="quiet" size="compact" disabled={busy} aria-label={`Add variant for ${actionName}`} onClick={() => onAddVariant(item.id)}>Add variant</Button>
                <Button variant="quiet" size="compact" disabled={busy} aria-label={`Edit ${actionName}`} onClick={() => onEdit(item.id)}>Edit</Button>
                <Button variant="quiet" size="compact" disabled={busy} aria-label={`Remove ${actionName}`} onClick={() => onRemove(item.id)}>Remove</Button></> : null}
            </div></td>
          </tr><tr id={detailsId} hidden={!open}><td colSpan={showPrices ? 7 : 6}><dl className="knowledge-material-row-details">
            <div><dt>Lead time</dt><dd>{item.details?.leadTimeDays !== undefined
              ? `${item.details.leadTimeDays} ${item.details.leadTimeDays === 1 ? "day" : "days"}`
              : item.leadTime ? leadTimes[item.leadTime] : "Not set"}</dd></div>
            <div><dt>Physical verification before delivery</dt><dd>{yesNo(item.verificationBeforeDelivery)}</dd></div>
            <div><dt>Physical verification after delivery</dt><dd>{yesNo(item.verificationAfterDelivery)}</dd></div>
            <div><dt>Check stock before ordering</dt><dd>{yesNo(item.stockCheckRequired)}</dd></div>
            {item.packQuantity && <div><dt>Pack quantity</dt><dd>{item.packQuantity.quantity} {item.packQuantity.unit}</dd></div>}
            {item.beforeDeliveryResponsibleRoles?.length ? <MaterialValue label="Before-delivery verifiers"
              value={item.beforeDeliveryResponsibleRoles.map(role => MATERIAL_VERIFICATION_ROLE_LABELS[role]).join(", ")} /> : null}
            {item.afterDeliveryResponsibleRoles?.length ? <MaterialValue label="After-delivery verifiers"
              value={item.afterDeliveryResponsibleRoles.map(role => MATERIAL_VERIFICATION_ROLE_LABELS[role]).join(", ")} /> : null}
            {open && item.details && <SavedMaterialDetails item={item} source={detailsSource} units={units} categories={categories} />}
            {open && specifications && (item.materialTypeId && item.specification
              ? <SavedMaterialSpecifications source={specifications} typeId={item.materialTypeId} specification={item.specification} />
              : <div><dt>Specification values</dt><dd>No specification values saved for this item.</dd></div>)}
          </dl>{open && renderItemSettings?.(item)}</td></tr></tbody>;
        })}
      </table>
    </div>}
  </section>;
}


function SavedMaterialDetails({ item, source, units, categories }: {
  item: KnowledgeMaterialItem;
  source?: MaterialDetailsDataSource;
  units?: readonly MaterialUnitOption[];
  categories?: readonly KnowledgeMaterialOption[];
}) {
  const details = item.details!;
  const name = useQuery({
    queryKey: [...(source?.key ?? []), "name", details.materialId],
    queryFn: () => source!.names({ id: details.materialId }),
    enabled: Boolean(source && details.materialId)
  });
  const product = details.product;
  return <>
    <MaterialValue label="Material Name" value={name.data?.items[0]?.name} />
    <MaterialValue label="Material Category" value={categories?.find(category => category.id === details.categoryId)?.name} />
    <MaterialValue label="Material Code / SKU" value={details.sku} />
    <MaterialValue label="Material Unit" value={units?.find(unit => unit.id === details.materialUnitId)?.name} />
    <MaterialValue label="Pack Unit" value={units?.find(unit => unit.id === details.packUnitId)?.name} />
    <MaterialValue label="Product code" value={product?.code} />
    <MaterialValue label="Model / Series" value={product?.model} />
    <MaterialValue label="Available sizes" value={product?.sizes?.join(", ")} />
    <MaterialValue label="Available finishes" value={product?.finishes?.join(", ")} />
    <MaterialValue label="Available variants" value={product?.variants?.join(", ")} />
    {product?.warrantyMonths && <MaterialValue label="Product warranty" value={`${product.warrantyMonths} months`} />}
  </>;
}

function MaterialValue({ label, value }: { label: string; value?: string }) {
  return value ? <div><dt>{label}</dt><dd>{value}</dd></div> : null;
}
