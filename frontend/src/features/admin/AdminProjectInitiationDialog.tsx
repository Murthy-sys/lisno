import { LEAD_FLOOR_PLAN_MAX_BYTES } from "../leads/leadSiteScopePresentation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode
} from "react";

import {
  BUILDER_PROJECT_MAX_LENGTH,
  CARPET_AREA_MAX_SQFT,
  CARPET_AREA_MIN_SQFT,
  DECISION_MAKERS_MAX_LENGTH,
  INITIATION_NEXT_ACTION_LABELS,
  INITIATION_NEXT_ACTION_TYPES,
  LEAD_BUDGET_BANDS,
  LEAD_BUDGET_BAND_LABELS,
  LEAD_FLOOR_PLAN_EXTENSIONS,
  LEAD_FLOOR_PLAN_MIME_TYPES,
  LEAD_TEMPERATURES,
  LEAD_TEMPERATURE_LABELS,
  NATIVE_PLACE_MAX_LENGTH,
  PROJECT_CATEGORY_OPTIONS,
  PROJECT_LANGUAGE_OPTIONS,
  REFERRAL_LEAD_SOURCES,
  REFERRED_BY_NAME_MAX_LENGTH,
  SITE_ADDRESS_MAX_LENGTH,
  isProjectCalendarDate,
  type InitiationNextActionType,
  type LeadBudgetBand,
  type LeadRoom,
  type LeadTemperature,
  type ProjectCategory,
  type ProjectLanguage
} from "../../../../shared/projects/projectInitiation";
import { ProjectLanguageMultiSelect } from "./ProjectLanguageMultiSelect";
import { LeadRoomMultiSelect } from "./LeadRoomMultiSelect";
import { ApiError } from "../../api/client";
import { projectClientInvitationKeys } from "../../auth/projectClientInvitationsApi";
import type {
  InitiatedAdminProjectSummary
} from "../../api/types";
import { useFeedback } from "../../components/feedback/FeedbackProvider";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, FileInput, Input, Select, Textarea, type FieldControlProps } from "../../components/ui/Field";
import {
  adminProjectKeys,
  initiateAdminProject,
  type ProjectInitiationInput,
  type ProjectInitiationResult
} from "./adminProjectsApi";
import { uploadLeadFloorPlan } from "../leads/leadFloorPlanApi";
import { formatLeadDate, nextActionDateWindow } from "../leads/leadFollowUpPresentation";
import { leadKeys } from "../leads/leadsApi";
import { dashboardKeys } from "./dashboard/superAdminDashboardApi";
import { propertyTypes } from "../leads/propertyTypes";
import { NextActionDateTime } from "./NextActionDateTime";

interface ProjectInitiationForm {
  clientName: string;
  clientEmail: string;
  clientMobile: string;
  nativePlace: string;
  languagesKnown: ProjectLanguage[];
  preferredLanguage: ProjectLanguage | "";
  projectName: string;
  cityName: string;
  propertyType: string;
  category: ProjectCategory | "";
  leadTemperature: LeadTemperature | "";
  siteAddress: string;
  builder: string;
  areaSqft: string;
  possessionDate: string;
  roomsInScope: LeadRoom[];
  decisionMakers: string;
  budgetBand: LeadBudgetBand | "";
  closureTentativeDate: string;
  source: string;
  otherSource: string;
  referredByName: string;
  nextActionType: InitiationNextActionType | "";
  nextActionAt: string;
}

const emptyForm: ProjectInitiationForm = {
  clientName: "",
  clientEmail: "",
  clientMobile: "",
  nativePlace: "",
  languagesKnown: [],
  preferredLanguage: "",
  projectName: "",
  cityName: "",
  propertyType: "",
  category: "",
  leadTemperature: "",
  siteAddress: "",
  builder: "",
  areaSqft: "",
  possessionDate: "",
  roomsInScope: [],
  decisionMakers: "",
  budgetBand: "",
  closureTentativeDate: "",
  source: "",
  otherSource: "",
  referredByName: "",
  nextActionType: "",
  nextActionAt: ""
};

const sourceOptions = [
  "Instagram", "Facebook", "YouTube", "Google Search", "Google Maps", "Website",
  "Existing customer", "Customer referral", "Architect / designer referral",
  "Builder / broker referral", "Walk-in", "Exhibition / event", "Other"
] as const;

function resolvedSource(form: ProjectInitiationForm) {
  return (form.source === "Other" ? form.otherSource : form.source).trim();
}

/** A form value, or the floor plan file, which is held outside the form values. */
type FieldKey = Exclude<keyof ProjectInitiationForm, "otherSource"> | "floorPlan";
type ListFormKey = "languagesKnown" | "roomsInScope";
type TextFormKey = Exclude<keyof ProjectInitiationForm, ListFormKey>;

const labels: Record<FieldKey, string> = {
  clientName: "Client name",
  clientEmail: "Client email",
  clientMobile: "Mobile",
  nativePlace: "Native",
  languagesKnown: "Languages Known",
  preferredLanguage: "Most Preferred Language",
  projectName: "Project / property name",
  cityName: "Project city",
  propertyType: "Property type",
  category: "Category",
  leadTemperature: "Lead temperature",
  siteAddress: "Site address",
  builder: "Builder / project",
  areaSqft: "Carpet area (sq ft)",
  possessionDate: "Possession / key date",
  roomsInScope: "Rooms in scope",
  floorPlan: "Floor plan",
  decisionMakers: "Decision makers",
  budgetBand: "Budget",
  closureTentativeDate: "Closure Tentative Date",
  source: "Source",
  referredByName: "Referred by",
  nextActionType: "Next action",
  nextActionAt: "Next action date"
};

/** Visual order; it also decides which invalid field receives focus first. */
const clientAndPropertyFields = [
  "clientName", "clientEmail", "clientMobile", "nativePlace", "languagesKnown", "preferredLanguage",
  "projectName", "cityName", "propertyType", "category", "leadTemperature"
] as const satisfies readonly FieldKey[];
const siteAndScopeFields = [
  "siteAddress", "builder", "areaSqft", "possessionDate", "roomsInScope", "floorPlan", "decisionMakers"
] as const satisfies readonly FieldKey[];
const commercialFields = [
  "budgetBand", "closureTentativeDate", "source", "referredByName", "nextActionType", "nextActionAt"
] as const satisfies readonly FieldKey[];
const fieldOrder: readonly FieldKey[] = [...clientAndPropertyFields, ...siteAndScopeFields, ...commercialFields];

const requiredFields = new Set<FieldKey>([
  "clientName", "clientEmail", "clientMobile", "projectName", "propertyType",
  "leadTemperature", "nextActionType", "nextActionAt"
]);

const halfWidthFields = new Set<FieldKey>([
  "clientEmail", "clientMobile", "languagesKnown", "preferredLanguage", "cityName", "propertyType",
  "category", "leadTemperature", "builder", "areaSqft"
]);

const textInputs: Partial<Record<TextFormKey, { type?: string; placeholder: string; maxLength?: number; inputMode?: "numeric" }>> = {
  clientName: { placeholder: "Enter client name" },
  clientEmail: { type: "email", placeholder: "example@email.com" },
  clientMobile: { placeholder: "Enter mobile number" },
  nativePlace: { placeholder: "Enter hometown / native place", maxLength: NATIVE_PLACE_MAX_LENGTH },
  projectName: { placeholder: "Enter project / property name" },
  cityName: { placeholder: "Enter city for vendor matching" },
  builder: { placeholder: "Enter builder or project name", maxLength: BUILDER_PROJECT_MAX_LENGTH },
  areaSqft: { placeholder: "e.g. 1450", inputMode: "numeric" },
  decisionMakers: { placeholder: "e.g. Mr Rao (owner), Mrs Rao", maxLength: DECISION_MAKERS_MAX_LENGTH },
  referredByName: { placeholder: "Enter the referrer's name", maxLength: REFERRED_BY_NAME_MAX_LENGTH }
};

const selects: Partial<Record<TextFormKey, { placeholder: string; options: ReadonlyArray<{ value: string; label: string }> }>> = {
  preferredLanguage: { placeholder: "Select preferred language", options: PROJECT_LANGUAGE_OPTIONS },
  category: { placeholder: "Select category", options: PROJECT_CATEGORY_OPTIONS },
  propertyType: { placeholder: "Select property type", options: propertyTypes.map((value) => ({ value, label: value })) },
  leadTemperature: { placeholder: "Select lead temperature", options: LEAD_TEMPERATURES.map((value) => ({ value, label: LEAD_TEMPERATURE_LABELS[value] })) },
  budgetBand: { placeholder: "Select budget", options: LEAD_BUDGET_BANDS.map((value) => ({ value, label: LEAD_BUDGET_BAND_LABELS[value] })) },
  source: { placeholder: "Select source", options: sourceOptions.map((value) => ({ value, label: value })) },
  nextActionType: { placeholder: "Select next action", options: INITIATION_NEXT_ACTION_TYPES.map((value) => ({ value, label: INITIATION_NEXT_ACTION_LABELS[value] })) }
};

const maxLengths: Array<[TextFormKey, number]> = [
  ["nativePlace", NATIVE_PLACE_MAX_LENGTH],
  ["siteAddress", SITE_ADDRESS_MAX_LENGTH],
  ["builder", BUILDER_PROJECT_MAX_LENGTH],
  ["decisionMakers", DECISION_MAKERS_MAX_LENGTH],
  ["referredByName", REFERRED_BY_NAME_MAX_LENGTH]
];

/**
 * Checked before upload so an obviously unusable file never leaves the browser.
 * The server's own type, signature and size checks remain authoritative.
 */
/** Same client-side limit as the lead page; the server is authoritative. */
export const FLOOR_PLAN_MAX_BYTES = LEAD_FLOOR_PLAN_MAX_BYTES;
const floorPlanAccept = [...LEAD_FLOOR_PLAN_EXTENSIONS, ...LEAD_FLOOR_PLAN_MIME_TYPES].join(",");

function floorPlanProblem(file: File): string | null {
  const dot = file.name.lastIndexOf(".");
  const extension = dot < 0 ? "" : file.name.slice(dot).toLowerCase();
  const knownType = !file.type || (LEAD_FLOOR_PLAN_MIME_TYPES as readonly string[]).includes(file.type);
  if (!LEAD_FLOOR_PLAN_EXTENSIONS.includes(extension) || !knownType) return "Floor plan must be a PDF, JPG or PNG file.";
  if (file.size === 0) return "Floor plan file is empty.";
  if (file.size > FLOOR_PLAN_MAX_BYTES) return `Floor plan must be ${FLOOR_PLAN_MAX_BYTES / (1024 * 1024)} MB or smaller.`;
  return null;
}

function fileSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const isReferralSource = (source: string) => REFERRAL_LEAD_SOURCES.includes(source);
const windowEndLabel = (max: string) => formatLeadDate(`${max}T00:00:00+05:30`);

/** Mirrors the server rules; the result is keyed by request-body name, in visual order. */
function validate(form: ProjectInitiationForm): Record<string, string> {
  const found: Partial<Record<FieldKey, string>> = {};
  for (const key of fieldOrder) {
    if (!requiredFields.has(key) || key === "floorPlan" || key === "languagesKnown" || key === "roomsInScope") continue;
    if (!form[key].trim()) found[key] = `${labels[key]} is required.`;
  }
  const source = resolvedSource(form);
  if (form.source === "Other" && !source) found.source = "Other source is required.";
  if (source.length > 200) found.source = "Source must be 200 characters or fewer.";
  for (const [key, max] of maxLengths) {
    if (form[key].trim().length > max) found[key as FieldKey] = `${labels[key as FieldKey]} must be ${max} characters or fewer.`;
  }
  const area = form.areaSqft.trim();
  if (area && !/^\d+$/.test(area)) found.areaSqft = "Carpet area must be a whole number.";
  else if (area && (Number(area) < CARPET_AREA_MIN_SQFT || Number(area) > CARPET_AREA_MAX_SQFT)) {
    found.areaSqft = `Carpet area must be between ${CARPET_AREA_MIN_SQFT.toLocaleString("en-IN")} and ${CARPET_AREA_MAX_SQFT.toLocaleString("en-IN")} sq ft.`;
  }
  if (form.possessionDate && !isProjectCalendarDate(form.possessionDate)) found.possessionDate = "Possession / key date must be valid.";
  if (form.closureTentativeDate && !isProjectCalendarDate(form.closureTentativeDate)) found.closureTentativeDate = "Closure Tentative Date must be valid.";
  if (form.nextActionAt) {
    const { min, max } = nextActionDateWindow();
    if (!isProjectCalendarDate(form.nextActionAt)) found.nextActionAt = "Next action date must be valid.";
    else if (form.nextActionAt < min || form.nextActionAt > max) found.nextActionAt = `Next action date must be between today and ${windowEndLabel(max)}.`;
  }
  const errors: Record<string, string> = {};
  for (const key of fieldOrder) if (found[key]) errors[key] = found[key];
  return errors;
}

type FocusTarget = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;

export function AdminProjectInitiationDialog({
  onClose,
  onCreated,
  assignmentMode = "estimator"
}: {
  onClose: () => void;
  onCreated: (project: InitiatedAdminProjectSummary) => void;
  assignmentMode?: "estimator" | "sales-manager";
}) {
  const salesInitiated = assignmentMode === "sales-manager";
  const queryClient = useQueryClient();
  const feedback = useFeedback();
  const [form, setForm] = useState<ProjectInitiationForm>(emptyForm);
  const [floorPlan, setFloorPlan] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const refs = useRef<Record<string, FocusTarget | null>>({});
  const retryUploadButton = useRef<HTMLButtonElement>(null);
  const submissionStarted = useRef(false);
  const initiationKey = useRef<string | null>(null);
  const [retryInput, setRetryInput] = useState<ProjectInitiationInput | null>(null);
  /** Set once the project exists and only its floor plan is outstanding. */
  const [created, setCreated] = useState<ProjectInitiationResult | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const dateWindow = useMemo(() => nextActionDateWindow(), []);

  const focusFirst = (errors: Record<string, string>) => {
    // Mutation errors arrive before pending controls have been enabled again.
    window.setTimeout(() => {
      const position = (key: string) => {
        const index = fieldOrder.indexOf(key as FieldKey);
        return index < 0 ? fieldOrder.length : index;
      };
      const firstKey = Object.keys(errors)
        .sort((left, right) => position(left) - position(right))
        .map((key) => key === "source" && form.source === "Other" ? "otherSource" : key)
        .find((key) => refs.current[key] && !refs.current[key]?.disabled);
      if (firstKey) refs.current[firstKey]?.focus();
    }, 0);
  };

  const finish = (project: ProjectInitiationResult, floorPlanMissing = false) => {
    feedback.success({
      title: "Project initiated",
      message: (project.clientInvitation?.status === "linked"
        ? "Your project is ready. The existing client already has access; no invitation is needed."
        : project.clientInvitation && ["not_issued", "delivery_failed"].includes(project.clientInvitation.status)
        ? "Your project is ready. Check the client invitation status to send or retry the invitation."
        : salesInitiated
        ? "Your lead is ready. Super Admin can assign its Project Manager."
        : "Your project is ready. Sales is unassigned.") + (floorPlanMissing ? " The floor plan was not saved." : "")
    });
    onClose();
    onCreated(project);
  };

  const upload = useMutation({
    mutationFn: ({ project, file }: { project: ProjectInitiationResult; file: File }) =>
      uploadLeadFloorPlan(project.lead.id, file),
    onSuccess: async (_floorPlan, { project }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminProjectKeys.all }),
        queryClient.invalidateQueries({ queryKey: leadKeys.all })
      ]);
      finish(project);
    },
    onError: (cause) => {
      setUploadError(cause instanceof ApiError && cause.message ? cause.message : "The floor plan could not be uploaded.");
      window.setTimeout(() => retryUploadButton.current?.focus(), 0);
    }
  });

  const mutation = useMutation({
    mutationFn: initiateAdminProject,
    onSuccess: async (project) => {
      if (project.clientInvitation) {
        queryClient.setQueryData(projectClientInvitationKeys.detail(project.id), project.clientInvitation);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminProjectKeys.all }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
        queryClient.invalidateQueries({ queryKey: leadKeys.all })
      ]);
      // Only the owning Sales user may store a floor plan, so only the Sales panel offers one.
      if (salesInitiated && floorPlan) {
        // The project now exists: from here only the upload may be attempted again.
        setRetryInput(null);
        setCreated(project);
        setUploadError(null);
        upload.mutate({ project, file: floorPlan });
        return;
      }
      finish(project);
    },
    onError: (cause, attemptedInput) => {
      const uncertain = !(cause instanceof ApiError) || cause.status === 0 || cause.status >= 500;
      setRetryInput(uncertain ? attemptedInput : null);
      if (!uncertain) initiationKey.current = null;
      submissionStarted.current = false;
      const errors = cause instanceof ApiError && cause.fields ? cause.fields : {};
      setFieldErrors(errors);
      setSubmissionError(
        cause instanceof ApiError ? cause.message : "The project could not be initiated."
      );
      focusFirst(errors);
    }
  });

  const pending = mutation.isPending || upload.isPending;
  const controlsLocked = pending || Boolean(retryInput) || Boolean(created);
  const uploadFailed = Boolean(created) && !upload.isPending;

  const clearErrors = (...keys: string[]) => setFieldErrors((current) => {
    if (!keys.some((key) => current[key])) return current;
    const next = { ...current };
    for (const key of keys) delete next[key];
    return next;
  });

  const updateValue = <K extends keyof ProjectInitiationForm>(key: K, value: ProjectInitiationForm[K]) => {
    // A referrer only makes sense for a referral source, so it does not outlive one.
    const dropReferrer = key === "source" && !isReferralSource(value as string);
    setForm((current) => ({ ...current, [key]: value, ...(dropReferrer ? { referredByName: "" } : {}) }));
    clearErrors(key === "otherSource" ? "source" : key, ...(dropReferrer ? ["referredByName"] : []));
  };

  const update = (key: TextFormKey) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      updateValue(key, event.target.value as ProjectInitiationForm[typeof key]);

  const chooseFloorPlan = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    const problem = file ? floorPlanProblem(file) : null;
    if (problem) {
      // A rejected file is not kept, so it can never be uploaded by a later submit.
      event.target.value = "";
      setFloorPlan(null);
      setFieldErrors((current) => ({ ...current, floorPlan: problem }));
      return;
    }
    setFloorPlan(file);
    clearErrors("floorPlan");
  };

  const removeFloorPlan = () => {
    const input = refs.current.floorPlan;
    if (input instanceof HTMLInputElement) input.value = "";
    setFloorPlan(null);
    clearErrors("floorPlan");
    input?.focus();
  };

  const retryUpload = () => {
    if (!created || !floorPlan || upload.isPending) return;
    setUploadError(null);
    upload.mutate({ project: created, file: floorPlan });
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Once the project exists this form must never create another one.
    if (created || submissionStarted.current || pending) return;
    if (retryInput) {
      submissionStarted.current = true;
      setSubmissionError(null);
      mutation.mutate(retryInput);
      return;
    }
    setSubmissionError(null);
    const errors = { ...validate(form), ...(salesInitiated && fieldErrors.floorPlan ? { floorPlan: fieldErrors.floorPlan } : {}) };
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirst(errors);
      return;
    }

    const source = resolvedSource(form);
    initiationKey.current ??= crypto.randomUUID();
    const input: ProjectInitiationInput = {
      initiationKey: initiationKey.current,
      clientName: form.clientName.trim(),
      clientEmail: form.clientEmail.trim(),
      clientMobile: form.clientMobile.trim(),
      projectName: form.projectName.trim(),
      ...(form.cityName.trim() ? { cityName: form.cityName.trim() } : {}),
      propertyType: form.propertyType.trim(),
      ...(source ? { source } : {}),
      nativePlace: form.nativePlace.trim() || null,
      closureTentativeDate: form.closureTentativeDate || null,
      category: form.category || null,
      languagesKnown: form.languagesKnown,
      preferredLanguage: form.preferredLanguage || null,
      siteAddress: form.siteAddress.trim() || null,
      builder: form.builder.trim() || null,
      areaSqft: form.areaSqft.trim() ? Number(form.areaSqft.trim()) : null,
      possessionDate: form.possessionDate || null,
      roomsInScope: form.roomsInScope,
      decisionMakers: form.decisionMakers.trim() || null,
      referredByName: isReferralSource(form.source) ? form.referredByName.trim() || null : null,
      leadTemperature: form.leadTemperature as LeadTemperature,
      budgetBand: form.budgetBand || null,
      nextActionType: form.nextActionType as InitiationNextActionType,
      // The initiation form collects a local calendar date; the API stores a timestamp.
      // The start of the chosen day in India, so the server reads the same calendar date in any browser zone.
      nextActionAt: new Date(`${form.nextActionAt}T00:00:00+05:30`).toISOString()
    };
    submissionStarted.current = true;
    mutation.mutate(input);
  };

  const control = (key: FieldKey, controlProps: FieldControlProps): ReactNode => {
    const setRef = (node: FocusTarget | null) => { refs.current[key] = node; };
    if (key === "languagesKnown") {
      return <ProjectLanguageMultiSelect {...controlProps} value={form.languagesKnown}
        onChange={(value) => updateValue(key, value)} inputRef={setRef} disabled={controlsLocked} />;
    }
    if (key === "roomsInScope") {
      return <LeadRoomMultiSelect {...controlProps} value={form.roomsInScope}
        onChange={(value) => updateValue(key, value)} inputRef={setRef} disabled={controlsLocked} />;
    }
    if (key === "floorPlan") {
      const nameId = `${controlProps.id}-chosen`;
      return (
        <div className="admin-project-form__file">
          <FileInput {...controlProps} ref={setRef} name={key} accept={floorPlanAccept}
            aria-describedby={[controlProps["aria-describedby"], floorPlan ? nameId : undefined].filter(Boolean).join(" ") || undefined}
            onChange={chooseFloorPlan} disabled={controlsLocked} />
          {floorPlan ? (
            <p className="admin-project-form__file-chosen">
              <span id={nameId}>
                <span className="admin-project-form__file-name">{floorPlan.name}</span>
                <span className="admin-project-form__file-size">{fileSize(floorPlan.size)}</span>
              </span>
              <Button variant="quiet" size="compact" aria-label="Remove floor plan"
                onClick={removeFloorPlan} disabled={controlsLocked}>Remove</Button>
            </p>
          ) : null}
        </div>
      );
    }
    if (key === "nextActionAt" || key === "closureTentativeDate" || key === "possessionDate") {
      return <NextActionDateTime {...controlProps}
        calendarLabel={key === "closureTentativeDate" ? "Choose closure tentative date" : key === "possessionDate" ? "Choose possession / key date" : undefined}
        clearable={key !== "nextActionAt"}
        min={key === "nextActionAt" ? dateWindow.min : undefined} max={key === "nextActionAt" ? dateWindow.max : undefined}
        value={form[key]} onChange={(value) => updateValue(key, value)}
        inputRef={setRef} disabled={controlsLocked} />;
    }
    if (key === "siteAddress") {
      return <Textarea {...controlProps} ref={setRef} name={key} rows={2}
        placeholder="Enter flat, tower, street and area" maxLength={SITE_ADDRESS_MAX_LENGTH}
        value={form.siteAddress} onChange={update(key)} disabled={controlsLocked} />;
    }
    const select = selects[key];
    if (select) {
      return (
        <Select {...controlProps} ref={setRef} name={key} value={form[key]} onChange={update(key)} disabled={controlsLocked}>
          <option value="">{select.placeholder}</option>
          {select.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </Select>
      );
    }
    const text = textInputs[key];
    return <Input {...controlProps} ref={setRef} name={key} type={text?.type ?? "text"}
      inputMode={text?.inputMode} placeholder={text?.placeholder} maxLength={text?.maxLength}
      value={form[key]} onChange={update(key)} disabled={controlsLocked} />;
  };

  const hints: Partial<Record<FieldKey, string>> = {
    source: "How did the client hear about Lisno?",
    areaSqft: `Whole number, ${CARPET_AREA_MIN_SQFT.toLocaleString("en-IN")} to ${CARPET_AREA_MAX_SQFT.toLocaleString("en-IN")}.`,
    floorPlan: `One PDF, JPG or PNG file, up to ${FLOOR_PLAN_MAX_BYTES / (1024 * 1024)} MB.`,
    nextActionAt: `Today to ${windowEndLabel(dateWindow.max)}.`
  };

  const field = (key: FieldKey) => (
    <Field
      key={key}
      className={halfWidthFields.has(key) ? undefined : "admin-project-form__wide"}
      id={`admin-project-${key}`}
      label={labels[key]}
      required={requiredFields.has(key)}
      hint={hints[key]}
      error={key === "source" && form.source === "Other" ? undefined : fieldErrors[key]}
    >
      {(controlProps) => <div className="admin-project-form__control">{control(key, controlProps)}</div>}
    </Field>
  );

  const otherSource = form.source === "Other" ? (
    <Field key="otherSource" className="admin-project-form__wide" id="admin-project-otherSource"
      label="Other source" required error={fieldErrors.source}>
      {(controlProps) => (
        <Input {...controlProps} ref={(node) => { refs.current.otherSource = node; }}
          name="otherSource" value={form.otherSource} onChange={update("otherSource")}
          placeholder="Enter source" maxLength={200} disabled={controlsLocked} />
      )}
    </Field>
  ) : null;

  const dirty = !created && (floorPlan !== null || Object.entries(form).some(([key, value]) =>
    Array.isArray(value) ? value.length > 0 : value !== emptyForm[key as keyof ProjectInitiationForm]));

  return (
    <ContextPanel
      open
      eyebrow="Project administration"
      title="Initiate project"
      description={salesInitiated
        ? "Create your project. Super Admin can assign its Project Manager. The six-stage design workflow is included."
        : "Create the project with Sales unassigned. The six-stage design workflow is included."}
      onClose={created ? () => finish(created, true) : onClose}
      busy={pending}
      width="wide"
      dirty={dirty}
      className="administration-context-panel"
      footer={({ requestClose }) => created ? (
        <div className="modal-form__actions admin-project-form__actions">
          <Button variant="secondary" onClick={requestClose} disabled={pending}>Close</Button>
          <Button ref={retryUploadButton} onClick={retryUpload} busy={upload.isPending} busyLabel="Uploading floor plan…" disabled={pending}>Retry upload</Button>
        </div>
      ) : (
        <div className="modal-form__actions admin-project-form__actions">
          <Button variant="destructive-outline" onClick={requestClose} disabled={pending}>Cancel</Button>
          <Button type="submit" form="admin-project-initiation-form" busy={pending} busyLabel="Initiating…" disabled={pending}>{retryInput ? "Retry initiation" : "Initiate project"}</Button>
        </div>
      )}
    >
      <form id="admin-project-initiation-form" className="modal-form admin-project-form" onSubmit={submit} noValidate>
        {submissionError && !created ? <div className="form-alert admin-project-form__alert" role="alert">{submissionError}</div> : null}
        {retryInput ? <p className="ui-field__hint admin-project-form__wide" role="status">The previous request may have completed. Retry initiation to recover its result before changing this form.</p> : null}
        {upload.isPending ? <p className="ui-field__hint admin-project-form__wide" role="status">The project was created. Uploading floor plan…</p> : null}
        {uploadFailed ? (
          <div className="form-alert admin-project-form__alert" role="alert">
            <strong>The project was created, but the floor plan was not saved.</strong>
            {uploadError ? <span> {uploadError}</span> : null}
            <span> Retry the upload, or close to continue without the floor plan.</span>
          </div>
        ) : null}
        {clientAndPropertyFields.map(field)}
        <div className="admin-project-form__group" role="group" aria-labelledby="admin-project-site-scope-title">
          <h3 id="admin-project-site-scope-title" className="admin-project-form__group-title">Site and scope</h3>
          {/* Only the Sales user who will own the lead may store a floor plan, so the picker is theirs alone. */}
          {siteAndScopeFields.filter((key) => salesInitiated || key !== "floorPlan").map(field)}
        </div>
        {commercialFields.flatMap((key) => key === "source" ? [field(key), otherSource]
          : key === "referredByName" ? (isReferralSource(form.source) ? [field(key)] : [])
          : [field(key)])}
      </form>
    </ContextPanel>
  );
}
