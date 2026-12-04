/** Public project material-selection contract. Storage references and prices never leave the service. */
export type MaterialSelectionOptionId = "option-1" | "option-2";
export type MaterialSelectionStatus = "needs_options" | "awaiting_client" | "changes_requested" | "approved" | "configuration_issue";
export type MaterialSelectionRoundStatus = "draft" | "published" | "changes_requested" | "withdrawn" | "approved";
export type MaterialSelectionOptionMode = "catalogue" | "image_only" | "configured" | "material_pair";
export type MaterialSelectionAction = "configure_materials" | "initialize_images" | "save_draft" | "upload_image" | "remove_image" | "publish" | "withdraw" | "revise" | "approve" | "request_changes";

export interface MaterialSelectionConfiguredRow {
  specificationFingerprint?: string;
  id: string;
  description: string | null;
  brandName: string | null;
  materialTypeName: string | null;
  packSize: string | null;
  minimumOrderQuantity: number | null;
  selectable: boolean;
  issues: string[];
}

export interface MaterialSelectionConfiguredSnapshot {
  specificationFingerprint?: string;
  id: string;
  description: string;
  brandName: string;
  materialTypeName: string;
  packSize: string | null;
  minimumOrderQuantity: number | null;
}

export interface MaterialSelectionMaterial {
  specificationFingerprint?: string;
  id: string;
  description: string;
  brandName: string;
  materialTypeName: string;
  packSize: string;
}

export interface MaterialSelectionImage {
  id: string;
  filename: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  byteSize: number;
}

export interface MaterialSelectionOption {
  id: MaterialSelectionOptionId;
  materialItemId: string | null;
  material: MaterialSelectionMaterial | null;
  configuredMaterial?: MaterialSelectionConfiguredSnapshot | null;
  note: string;
  image: MaterialSelectionImage | null;
}

export interface MaterialSelectionRound {
  id: string;
  optionMode: MaterialSelectionOptionMode;
  number: number;
  status: MaterialSelectionRoundStatus;
  createdAt: string;
  submittedAt: string | null;
  approvedAt: string | null;
  decidedAt: string | null;
  selectedOptionId: MaterialSelectionOptionId | null;
  decisionNote: string | null;
  options: MaterialSelectionOption[];
}

export interface MaterialSelectionDetail {
  projectId: string;
  origin: "automatic" | "manual";
  requiresPhysicalApproval: boolean;
  id: string;
  lineItemId: string;
  mainLineId: string;
  lineName: string;
  roomId: string | null;
  roomName: string | null;
  version: number;
  sourceToken: string | null;
  status: MaterialSelectionStatus;
  issues: string[];
  availableMaterials: MaterialSelectionMaterial[];
  configuredMaterials: MaterialSelectionConfiguredRow[];
  preparationMode: "configured" | "image_only" | "material_rows" | null;
  preparationSourceToken: string | null;
  rounds: MaterialSelectionRound[];
  currentRoundId: string | null;
  availableActions: MaterialSelectionAction[];
  /** Independent material pairs; legacy Main Line rounds remain in rounds. */
  materialRows?: MaterialSelectionRowDetail[];
  materialRowsGeneration?: number | null;
}

export type MaterialSelectionRowAction = "select_brand" | "prepare" | "upload_image" | "remove_image" | "publish" | "withdraw" | "revise" | "approve" | "request_changes";

export interface MaterialSelectionRowDetail {
  materialTypeId?: string | null;
  brandId?: string | null;
  selectedForType?: boolean;
  materialItemId: string;
  generation: number;
  version: number;
  sourceToken: string | null;
  material: MaterialSelectionConfiguredSnapshot | null;
  status: MaterialSelectionStatus;
  issues: string[];
  rounds: MaterialSelectionRound[];
  currentRoundId: string | null;
  availableActions: MaterialSelectionRowAction[];
}

export interface MaterialSelectionRowCommand extends MaterialSelectionCommandBase {
  generation: number;
}

export interface MaterialSelectionRowPrepareCommand extends MaterialSelectionRowCommand {
  selectBrand?: true;
  retainImages?: Array<{ optionId: MaterialSelectionOptionId; imageId: string }>;
}

export interface MaterialSelectionRowRoundCommand extends MaterialSelectionRoundCommand {
  generation: number;
}

export interface MaterialSelectionsView {
  projectId: string;
  kickoffAvailable: boolean;
  readOnly: boolean;
  pendingCount: number;
  canPrepare: boolean;
  issues: string[];
  items: MaterialSelectionDetail[];
}

export interface MaterialSelectionCommandBase {
  expectedVersion: number;
  sourceToken: string;
  idempotencyKey: string;
}

export interface MaterialSelectionCandidate {
  selectionId: string;
  lineItemId: string;
  mainLineId: string;
  lineName: string;
  roomId: string | null;
  roomName: string | null;
  sourceToken: string;
}

export interface MaterialSelectionCandidatesView {
  projectId: string;
  canAdd: boolean;
  issues: string[];
  items: MaterialSelectionCandidate[];
}

export interface MaterialSelectionAddCommand extends MaterialSelectionCommandBase {
  selectionId: string;
  expectedVersion: 0;
}

export interface MaterialSelectionDraftCommand extends MaterialSelectionCommandBase {
  options: Array<{ id: MaterialSelectionOptionId; materialItemId: string | null; note: string }>;
}

export interface MaterialSelectionConfigureCommand extends MaterialSelectionCommandBase {
  options: Array<{ id: MaterialSelectionOptionId; materialItemId: string; retainImageId?: string }>;
}

export interface MaterialSelectionRoundCommand extends MaterialSelectionCommandBase {
  action: "publish" | "withdraw" | "revise" | "approve" | "request_changes";
  optionId?: MaterialSelectionOptionId;
  note?: string;
}
