import { CaseSharing } from "./CaseSharing";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { PageHeader } from "../../components/ui/PageHeader";
import "./caseStudies.css";

interface Study {
  locked?: boolean;
  id: string;
  version: number;
  ready: boolean;
  before: boolean;
  after: boolean;
  propertyType: string;
  area: number | null;
  builder: string;
  city?: string;
  missing?: string[];
  locality: string;
  tier: string;
  scope: string;
  valuePaise: number | null;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string;
  actualEnd: string;
  quote: string;
  consent: string;
}
type Match = Pick<Study, "id" | "propertyType" | "area" | "tier" | "actualStart" | "actualEnd"> & {
  similar: boolean;
  proximity: "exact" | "nearby";
};
interface Matches {
  tier: string;
  version: number;
  locationKnown: boolean;
  city?: string;
  locality?: string;
  nearby?: string[];
  budgetKnown: boolean;
  items: Match[];
}
const tiers = ["Functional", "Premium", "Signature"];
const sides = ["before", "after"] as const;
const formatDate = (date: string) =>
  date
    ? new Date(date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : "Pending";
const tierOptions = tiers.map((t) => <option key={t}>{t}</option>);
function Failure({ retry }: { retry: () => void }) {
  return (
    <p role="alert">
      Case studies unavailable.{" "}
      <Button variant="secondary" onClick={retry}>
        Try again
      </Button>
    </p>
  );
}
function PhotoPair({
  id,
  leadId,
  before = true,
  after = true,
}: {
  id: string;
  leadId?: string;
  before?: boolean;
  after?: boolean;
}) {
  return (
    <div className="study-pair">
      {sides.map(
        (side) =>
          (side === "before" ? before : after) && (
            <figure key={side}>
              <Photo
                path={
                  "/case-studies/" +
                  encodeURIComponent(id) +
                  "/photos/" +
                  side +
                  (leadId ? "?leadId=" + encodeURIComponent(leadId) : "")
                }
                side={side}
              />
              <figcaption>{side === "before" ? "Before" : "After"}</figcaption>
            </figure>
          ),
      )}
    </div>
  );
}
function Photo({ path, side }: { path: string; side: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let url = "";
    void apiClient
      .getBlob(path, { signal: controller.signal, showGlobalLoader: false })
      .then(({ blob }) => {
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob);
          setSrc(url);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSrc("error");
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  return src === "error" ? (
    <span role="alert">Image unavailable</span>
  ) : src ? (
    <img alt={side + " project view"} src={src} />
  ) : (
    <span role="status">Loading photo…</span>
  );
}
function Preview(props: Parameters<typeof PhotoPair>[0]) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Preview photos</summary>
      {open && <PhotoPair {...props} />}
    </details>
  );
}
export function LeadCaseStudies({
  leadId,
  stalled = false,
  compact = false,
}: {
  leadId: string;
  stalled?: boolean;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const path = "/leads/" + encodeURIComponent(leadId) + "/case-studies";
  const enabled = user?.role === "estimator_sales" && (!compact || stalled);
  const key = ["case-studies", user?.id, path];
  const query = useQuery({
    queryKey: key,
    queryFn: () => apiClient.get<Matches>(path, { showGlobalLoader: false }),
    enabled,
    retry: false,
    gcTime: 0,
  });
  const change = useMutation({
    mutationFn: (update: { tier: string; city?: string; locality?: string; nearby?: string[] }) =>
      apiClient.put<Matches>(path, { ...update, version: query.data?.version }),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      void client.invalidateQueries({ queryKey: ["leads", "page"] });
    },
  });
  if (!enabled) return null;
  const data = query.data;
  if (query.isError) return <Failure retry={() => void query.refetch()} />;
  if (!data) return <p role="status">Loading matching projects…</p>;
  const suggested =
    stalled && data.items.length > 0 ? (
      <p>
        Preview and share {data.items.length === 1 ? "this example" : "these two examples"} before the meeting:{" "}
        {data.items
          .slice(0, 2)
          .map((m) => m.propertyType + " · " + m.tier + " · " + m.area + " sq ft")
          .join(" / ")}
        .
      </p>
    ) : null;
  if (compact) return suggested;
  return (
    <section className="study-panel" aria-label="Matching case studies">
      <h2>Matching case studies</h2>
      <label>
        Preferred design tier
        <select
          value={data.tier}
          disabled={change.isPending}
          onChange={(e) => change.mutate({ tier: e.target.value })}
        >
          <option value="">No preference recorded</option>
          {tierOptions}
        </select>
      </label>
      <details>
        <summary>Location for matching</summary>
        <form
          className="study-fields"
          key={data.version}
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            change.mutate({
              tier: data.tier,
              city: String(fields.get("city")).trim(),
              locality: String(fields.get("locality")).trim(),
              nearby: String(fields.get("nearby"))
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            });
          }}
        >
          <label>
            City
            <input name="city" defaultValue={data.city} maxLength={120} />
          </label>
          <label>
            Lead locality
            <input name="locality" defaultValue={data.locality} maxLength={120} />
          </label>
          <label>
            Verified nearby localities in this city (comma separated)
            <input name="nearby" defaultValue={data.nearby?.join(", ")} />
          </label>
          <Button type="submit" busy={change.isPending}>
            Save location
          </Button>
        </form>
      </details>
      {change.isError && <p role="alert">{change.error.message}</p>}
      {!data.tier && <p>Choose the lead’s design tier to find matching projects.</p>}
      {!data.locationKnown && <p>Record a builder or enter the city and lead locality for matching.</p>}
      {!data.budgetKnown && <p>Record the lead’s budget to find projects within the 20% tolerance.</p>}
      {suggested}
      {data.items.length === 0 && data.tier && data.budgetKnown && data.locationKnown && (
        <p>No eligible completed projects match this lead yet.</p>
      )}
      {data.items.map((m) => (
          <article key={m.id}>
            <h3>
              {m.propertyType} · {m.tier} · {m.area} sq ft
            </h3>
            <p>
              {formatDate(m.actualStart)} to {formatDate(m.actualEnd)}
              {m.similar
                ? " · Same builder or locality"
                : " · Verified nearby locality"}
            </p>
            <Preview id={m.id} leadId={leadId} />
          </article>
      ))}
      <CaseSharing leadId={leadId} items={data.items} />
    </section>
  );
}
export function CaseStudyEditor({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const path = "/projects/" + encodeURIComponent(projectId) + "/case-study";
  const query = useQuery({
    queryKey: ["case-studies", user?.id, path],
    queryFn: () => apiClient.get<Study>(path, { showGlobalLoader: false }),
    enabled: expanded && user?.role === "site_manager",
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (user?.role !== "site_manager") return null;
  return (
    <details className="study-editor" onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>Project case study</summary>
      <section className="study-panel" aria-label="Project case study">
        {query.isError ? (
          <Failure retry={() => void query.refetch()} />
        ) : query.data ? (
          <Editor key={path + query.data.version} path={path} study={query.data} />
        ) : (
          <p role="status">Loading case study…</p>
        )}
      </section>
    </details>
  );
}
function Editor({ path, study }: { path: string; study: Study }) {
  const client = useQueryClient();
  const [dirty, setDirty] = useState(false);
  const save = useMutation({
    mutationFn: (input: FormData | { side: string; file: File } | "withdraw") => {
      if (input === "withdraw") {
        const { id, before, after, missing, locked, ...fields } = study;
        return apiClient.put<Study>(path, { ...fields, consent: "no" });
      }
      if (!(input instanceof FormData)) {
        const form = new FormData();
        form.append("file", input.file);
        return apiClient.putMultipart<Study>(path + "/" + input.side + "?version=" + study.version, form);
      }
      const data = Object.fromEntries(input.entries());
      const { value, area, ...fields } = data;
      return apiClient.put<Study>(path, {
        ...fields,
        area: area ? Number(area) : null,
        valuePaise: value ? Math.round(Number(value) * 100) : null,
        ready: data.ready === "yes",
        version: study.version,
      });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["case-studies"] }),
  });
  if (study.locked)
    return (
      <>
        <p role="status">This case study was accepted at project closure. Its details and photos are locked.</p>
        <PhotoPair id={study.id} before={study.before} after={study.after} />
        {study.consent === "yes" ? (
          <>
            <p>
              Withdrawing client consent stops future sharing and disables existing links. This cannot be undone
              here.
            </p>
            <Button type="button" busy={save.isPending} onClick={() => save.mutate("withdraw")}>
              Withdraw client consent
            </Button>
          </>
        ) : (
          <p>Client consent has not been granted or has been withdrawn. Sharing is disabled.</p>
        )}
        {save.error && <p role="alert">{save.error.message}</p>}
      </>
    );
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  };
  return (
    <>
      <p role="status">
        {study.ready ? "Ready" : study.version ? "Draft saved" : "New draft"} · Save project details before adding
        photos. Replacing a photo returns the case study to draft.
      </p>
      {study.missing?.length ? (
        <p>Before closure, complete these saved details: {study.missing.join(", ")}.</p>
      ) : null}
      <form onSubmit={submit} onChange={() => setDirty(true)}>
        <fieldset disabled={save.isPending} className="study-fields">
          <label>
            Property type / BHK
            <input name="propertyType" defaultValue={study.propertyType} placeholder="3BHK" maxLength={50} />
          </label>
          <label>
            Carpet area (sq ft)
            <input name="area" type="number" min={1} max={50000} defaultValue={study.area ?? ""} />
          </label>
          <label>
            Builder / project
            <input name="builder" maxLength={160} defaultValue={study.builder} />
          </label>
          <label>
            Project city
            <input name="city" defaultValue={study.city ?? ""} maxLength={120} />
          </label>
          <label>
            Locality
            <input name="locality" maxLength={120} defaultValue={study.locality} />
          </label>
          <label>
            Design tier
            <select name="tier" defaultValue={study.tier}>
              <option value="">Choose tier</option>
              {tierOptions}
            </select>
          </label>
          <label>
            Final value (₹)
            <input
              name="value"
              type="number"
              min={0.01}
              step="0.01"
              defaultValue={study.valuePaise === null ? "" : study.valuePaise / 100}
            />
          </label>
          {(["plannedStart", "plannedEnd", "actualStart", "actualEnd"] as const).map((name, i) => (
            <label key={name}>
              {["Planned start", "Planned end", "Actual start", "Actual end"][i]}
              <input name={name} type="date" defaultValue={study[name]} />
            </label>
          ))}
          <label>
            Scope
            <textarea name="scope" maxLength={1200} defaultValue={study.scope} />
          </label>
          <label>
            Client quote
            <textarea name="quote" maxLength={600} defaultValue={study.quote} />
          </label>
          <label>
            Client consent
            <select name="consent" defaultValue={study.consent}>
              <option value="unknown">Unknown</option>
              <option value="yes">Granted</option>
              <option value="no">Declined</option>
            </select>
          </label>
          <label>
            Readiness
            <select name="ready" defaultValue={study.ready ? "yes" : "no"}>
              <option value="no">Draft</option>
              <option value="yes">Ready</option>
            </select>
          </label>
          <Button type="submit" busy={save.isPending}>
            Save case study
          </Button>
        </fieldset>
      </form>
      {save.error && <p role="alert">{save.error.message}</p>}
      {study.version > 0 && (
        <>
          <p>
            Use JPEG or PNG up to 8 MB and 32 MP. Avoid people, names and addresses.{" "}
            {dirty ? "Save your edits to enable photo uploads." : ""}
          </p>
          <div className="study-fields">
            {sides.map((side) => (
              <label key={side}>
                {side === "before" ? "Before photo" : "After photo"}
                <input
                  type="file"
                  disabled={dirty || save.isPending}
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) save.mutate({ side, file });
                    e.target.value = "";
                  }}
                />
              </label>
            ))}
          </div>
          <PhotoPair id={study.id} before={study.before} after={study.after} />
        </>
      )}
    </>
  );
}
export function CaseStudyLibrary() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState("");
  const path = "/case-studies?page=" + page + filters;
  const query = useQuery({
    queryKey: ["case-studies", user?.id, path],
    queryFn: () => apiClient.get<{ more: boolean; items: (Study & { name: string })[] }>(path),
    retry: false,
    enabled: user?.role === "super_admin",
  });
  if (user?.role !== "super_admin") return null;
  return (
    <section className="study-panel">
      <PageHeader id="case-study-library-title" title="Case studies" />
      <form
        className="study-fields"
        onSubmit={(e) => {
          e.preventDefault();
          const params = new URLSearchParams();
          new FormData(e.currentTarget).forEach((value, key) => {
            if (value) params.set(key, String(value));
          });
          setFilters("&" + params);
          setPage(1);
        }}
      >
        <label>
          Project
          <input name="q" maxLength={100} />
        </label>
        <label>
          Property type
          <input name="propertyType" maxLength={50} />
        </label>
        <label>
          Locality
          <input name="location" maxLength={120} />
        </label>
        <label>
          Design tier
          <select name="tier">
            <option value="">All tiers</option>
            {tierOptions}
          </select>
        </label>
        <label>
          Readiness
          <select name="state">
            <option value="">All states</option>
            <option value="draft">Draft</option>
            <option value="ready">Ready</option>
          </select>
        </label>
        <Button type="submit">Search library</Button>
      </form>
      {query.isError ? (
        <Failure retry={() => void query.refetch()} />
      ) : !query.data ? (
        <p role="status">Loading case studies…</p>
      ) : (
        <>
          {!query.data.items.length && <p>No case studies found.</p>}
          {query.data.items.map((s) => (
            <article key={s.id}>
              <h2>
                {s.name} · {s.ready ? "Ready" : "Draft"}
              </h2>
              <p>
                {[
                  s.propertyType,
                  s.area && s.area + " sq ft",
                  s.builder,
                  s.locality,
                  s.tier,
                  s.valuePaise && "₹" + (s.valuePaise / 100).toLocaleString("en-IN"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p>
                Planned {formatDate(s.plannedStart)} to {formatDate(s.plannedEnd)} · Actual{" "}
                {formatDate(s.actualStart)} to {formatDate(s.actualEnd)}
              </p>
              <p>{s.scope}</p>
              <p>Client consent: {s.consent}</p>
              {s.quote && <blockquote>{s.quote}</blockquote>}
              {(s.before || s.after) && <Preview key={s.version} id={s.id} before={s.before} after={s.after} />}
            </article>
          ))}
          <nav aria-label="Case study pages">
            <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>{" "}
            Page {page}{" "}
            <Button variant="secondary" disabled={!query.data.more} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </nav>
        </>
      )}
    </section>
  );
}
