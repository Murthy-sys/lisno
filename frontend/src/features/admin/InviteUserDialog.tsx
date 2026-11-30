import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { PROJECT_LANGUAGE_OPTIONS, type ProjectLanguage } from "../../../../shared/projects/projectInitiation";

import { isActiveFrontendRole, ROLE_LABELS } from "../../api/authorization-contract";
import { ApiError } from "../../api/client";
import type {
  CreateUserInvitationInput,
  InvitableRole,
  UserInvitationItem
} from "../../api/types";
import { useFeedback } from "../../components/feedback/FeedbackProvider";
import { Button } from "../../components/ui/Button";
import { ContextPanel } from "../../components/ui/ContextPanel";
import { Field, Input, Select } from "../../components/ui/Field";
import { createUserInvitation, userInvitationKeys } from "./userInvitationsApi";
import { dashboardKeys } from "./dashboard/superAdminDashboardApi";
import { normalizeUserLocation, userLocationError } from "./userLocation";
import { normalizeUserLanguages } from "./userLanguages";
import { ProjectLanguageMultiSelect } from "./ProjectLanguageMultiSelect";

interface InviteUserDialogProps {
  roles: readonly InvitableRole[];
  superAdminUnavailable?: boolean;
  onClose(): void;
}

type InvitationField = keyof CreateUserInvitationInput;
type FieldErrors = Partial<Record<InvitationField, string>>;
type InvitationForm = Record<Exclude<InvitationField, "languagesKnown">, string> & { languagesKnown: ProjectLanguage[] };

const fieldOrder: InvitationField[] = ["name", "email", "role", "mobile", "location", "languagesKnown", "preferredLanguage"];
const controlCharacters = /[\u0000-\u001F\u007F-\u009F]/u;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const mobilePattern = /^\+?[0-9 ()-]+$/u;

function normalizeMobile(value: string): string {
  return value.trim().replace(/ +/gu, " ");
}

function validate(
  values: InvitationForm,
  roles: readonly InvitableRole[]
): { input?: CreateUserInvitationInput; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  const email = values.email.trim();
  const mobile = normalizeMobile(values.mobile);
  const digitCount = mobile.replace(/[^0-9]/gu, "").length;

  if (!name) errors.name = "Name is required.";
  else if (name.length > 120 || controlCharacters.test(values.name)) {
    errors.name = "Enter a valid name of 120 characters or fewer.";
  }
  if (!email) errors.email = "Email is required.";
  else if (
    email.length > 254 ||
    controlCharacters.test(values.email) ||
    !emailPattern.test(email)
  ) {
    errors.email = "Enter a valid email address.";
  }
  if (!roles.includes(values.role as InvitableRole)) {
    errors.role = "Choose an available role.";
  }
  if (!mobile) errors.mobile = "Mobile is required.";
  else if (
    mobile.length > 30 ||
    controlCharacters.test(values.mobile) ||
    !mobilePattern.test(mobile) ||
    digitCount < 7 ||
    digitCount > 15
  ) {
    errors.mobile = "Mobile must contain 7 to 15 ASCII digits.";
  }
  const locationError = userLocationError(values.location);
  const location = normalizeUserLocation(values.location);
  if (locationError) errors.location = locationError;

  if (Object.keys(errors).length > 0) return { errors };
  return {
    errors,
    input: {
      name,
      email,
      role: values.role as InvitableRole,
      mobile,
      ...(location ? { location } : {}),
      ...(values.languagesKnown.length ? { languagesKnown: normalizeUserLanguages(values.languagesKnown) } : {}),
      ...(values.preferredLanguage ? { preferredLanguage: values.preferredLanguage as ProjectLanguage } : {})
    }
  };
}

function deliveryMessage(invitation: UserInvitationItem): string {
  if (invitation.deliveryStatus === "sent") return "Email sent.";
  if (invitation.deliveryStatus === "queued") return "Email queued.";
  return "Email delivery failed. You can resend from the invitation list.";
}

export function InviteUserDialog({ roles: serverRoles, superAdminUnavailable = false, onClose }: InviteUserDialogProps) {
  const roles = useMemo(() => serverRoles.filter(isActiveFrontendRole), [serverRoles]);
  const defaultRole = roles.find(role => role !== "super_admin" || !superAdminUnavailable) ?? "";
  const queryClient = useQueryClient();
  const feedback = useFeedback();
  const [values, setValues] = useState<InvitationForm>({
    name: "",
    email: "",
    role: defaultRole,
    mobile: "",
    location: "",
    languagesKnown: [],
    preferredLanguage: ""
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [requestError, setRequestError] = useState("");
  const controls = useRef<Partial<Record<InvitationField, HTMLElement | null>>>({});
  const errorFocus = useRef<InvitationField | undefined>(undefined);

  const mutation = useMutation({
    mutationFn: createUserInvitation,
    retry: false,
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userInvitationKeys.all }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.all })
      ]);
      feedback.success({
        title: "Invitation created.",
        message: deliveryMessage(result)
      });
      onClose();
    },
    onError: (failure) => {
      if (failure instanceof ApiError && failure.status === 409) void queryClient.invalidateQueries({ queryKey: userInvitationKeys.all });
      if (failure instanceof ApiError && failure.fields) {
        const nextErrors: FieldErrors = {};
        for (const field of fieldOrder) {
          if (failure.fields[field]) nextErrors[field] = failure.fields[field];
        }
        if (Object.keys(nextErrors).length > 0) {
          errorFocus.current = fieldOrder.find((field) => nextErrors[field]);
          setErrors(nextErrors);
          return;
        }
      }
      setRequestError(
        failure instanceof ApiError &&
          failure.code === "INVITATION_DELIVERY_UNAVAILABLE"
          ? "Invitation delivery is unavailable. Your entries are preserved; try again later."
          : "The invitation could not be created. Review the details and try again."
      );
    }
  });

  useEffect(() => {
    if (mutation.isPending || !errorFocus.current) return;
    controls.current[errorFocus.current]?.focus();
    errorFocus.current = undefined;
  }, [errors, mutation.isPending]);

  useEffect(() => {
    if (roles.includes(values.role as InvitableRole)) return;
    setValues((current) => ({ ...current, role: defaultRole }));
  }, [roles, values.role, defaultRole]);

  const update = <Field extends InvitationField>(field: Field, value: InvitationForm[Field]) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setRequestError("");
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (mutation.isPending || (values.role === "super_admin" && superAdminUnavailable)) return;
    const result = validate(values, roles);
    setErrors(result.errors);
    setRequestError("");
    if (!result.input) {
      controls.current[fieldOrder.find((field) => result.errors[field])!]?.focus();
      return;
    }
    mutation.mutate(result.input);
  };

  return (
    <ContextPanel
      title="Invite user"
      eyebrow="User administration"
      description="Send a secure invitation to a staff member."
      busy={mutation.isPending}
      width="medium"
      dirty={Boolean(values.name || values.email || values.mobile || values.location || values.languagesKnown.length || values.preferredLanguage || values.role !== defaultRole)}
      className="administration-context-panel"
      footer={({ requestClose }) => (
        <div className="user-invitation-dialog__actions">
          <Button
            variant="destructive-outline"
            disabled={mutation.isPending}
            onClick={requestClose}
          >
            Cancel
          </Button>
          <Button
            type="submit" form="admin-user-invitation-form"
            busy={mutation.isPending}
            busyLabel="Sending…" disabled={values.role === "super_admin" && superAdminUnavailable}
          >
            Send invitation
          </Button>
        </div>
      )}
      onClose={onClose}
    >
      <form id="admin-user-invitation-form" className="user-invitation-dialog" onSubmit={submit} noValidate>
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {mutation.isPending ? "Sending invitation. Please wait." : ""}
        </p>
        {requestError ? (
          <p className="user-invitation-dialog__error" role="alert">
            {requestError}
          </p>
        ) : null}

        <Field id="invitation-name" label="Name" required error={errors.name}>
          {(controlProps) => (
            <Input
              {...controlProps}
              data-dialog-initial-focus
              autoComplete="name"
              value={values.name}
              disabled={mutation.isPending}
              ref={(element) => { controls.current.name = element; }}
              onChange={(event) => update("name", event.target.value)}
            />
          )}
        </Field>
        <Field id="invitation-email" label="Email" required error={errors.email}>
          {(controlProps) => (
            <Input
              {...controlProps}
              type="email"
              autoComplete="email"
              value={values.email}
              disabled={mutation.isPending}
              ref={(element) => { controls.current.email = element; }}
              onChange={(event) => update("email", event.target.value)}
            />
          )}
        </Field>
        <Field id="invitation-role" label="Role" required error={errors.role}>
          {(controlProps) => (
            <Select
              {...controlProps}
              value={values.role}
              disabled={mutation.isPending}
              ref={(element) => { controls.current.role = element; }}
              onChange={(event) => update("role", event.target.value)}
            >
              {roles.map((role) => (
                <option key={role} value={role} disabled={role === "super_admin" && superAdminUnavailable}>{ROLE_LABELS[role]}{role === "super_admin" && superAdminUnavailable ? " (all seats in use)" : ""}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field id="invitation-mobile" label="Mobile" required error={errors.mobile}>
          {(controlProps) => (
            <Input
              {...controlProps}
              type="tel"
              autoComplete="tel"
              value={values.mobile}
              disabled={mutation.isPending}
              ref={(element) => { controls.current.mobile = element; }}
              onChange={(event) => update("mobile", event.target.value)}
            />
          )}
        </Field>
        <Field id="invitation-location" label="Location" hint="City or area" error={errors.location}>
          {(controlProps) => (
            <Input
              {...controlProps}
              autoComplete="address-level2"
              value={values.location}
              disabled={mutation.isPending}
              ref={(element) => { controls.current.location = element; }}
              onChange={(event) => update("location", event.target.value)}
            />
          )}
        </Field>
        <Field id="invitation-languages-known" label="Known languages" error={errors.languagesKnown}>
          {(controlProps) => (
            <ProjectLanguageMultiSelect
              {...controlProps}
              value={values.languagesKnown}
              onChange={(value) => update("languagesKnown", value)}
              disabled={mutation.isPending}
              inputRef={(element) => { controls.current.languagesKnown = element; }}
            />
          )}
        </Field>
        <Field id="invitation-preferred-language" label="Preferred language" error={errors.preferredLanguage}>
          {(controlProps) => (
            <Select
              {...controlProps}
              value={values.preferredLanguage}
              onChange={(event) => update("preferredLanguage", event.target.value)}
              disabled={mutation.isPending}
              ref={(element) => { controls.current.preferredLanguage = element; }}
            >
              <option value="">Not set</option>
              {PROJECT_LANGUAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </Select>
          )}
        </Field>
      </form>
    </ContextPanel>
  );
}
