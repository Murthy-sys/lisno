import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import { useAuth } from "../../auth/AuthProvider";
import { Button } from "../../components/ui/Button";
import { PresentationContent, type Presentation } from "./SharedPresentation";

type Match = { id: string; propertyType: string; tier: string; area: number | null };
type Preview = Presentation & { proof: string; previewedAt: number; studies: { id: string; version: number }[] };
type Link = { id: string; expiresAt: string; issuedAt: string; count: number };
type History = { links: Link[]; opens: { id: string; openedAt: string }[] };
const pathFor = (leadId: string) => "/leads/" + encodeURIComponent(leadId) + "/case-shares";
const stamp = (value: string) =>
  new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "medium", timeZone: "Asia/Kolkata" });
function useHistory(leadId: string) {
  const { user } = useAuth();
  const path = pathFor(leadId);
  const queryKey = ["case-shares", user?.id, path];
  const cache = useQueryClient();
  const history = useQuery({
    queryKey,
    queryFn: ({ signal }) => apiClient.get<History>(path, { signal, showGlobalLoader: false }),
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
  });
  return { history, refresh: () => cache.invalidateQueries({ queryKey }), path };
}
export function CaseOpenHistory({ leadId }: { leadId: string }) {
  const { history } = useHistory(leadId);
  return (
    <section className="case-sharing" aria-label="Case study follow-ups">
      <h3>Case study follow-ups</h3>
      {history.isError ? (
        <p role="alert">Could not load link activity.</p>
      ) : history.data?.opens.length ? (
        <ul>
          {history.data.opens.map((event) => (
            <li key={event.id}>
              Link opened · <time dateTime={event.openedAt}>{stamp(event.openedAt)} IST</time>
            </li>
          ))}
        </ul>
      ) : (
        <p>{history.isPending ? "Checking link activity…" : "No opens recorded."}</p>
      )}
      <p>Latest 50 views. Viewer identity is unknown. Views do not count as replies.</p>
      <Button type="button" variant="secondary" onClick={() => void history.refetch()}>
        Refresh activity
      </Button>
    </section>
  );
}
export function CaseSharing({ leadId, items }: { leadId: string; items: readonly Match[] }) {
  return <SharingForm key={JSON.stringify([leadId, items])} leadId={leadId} items={items} />;
}
function SharingForm({ leadId, items }: { leadId: string; items: readonly Match[] }) {
  const { history, refresh, path } = useHistory(leadId);
  const [ids, setIds] = useState<string[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [notice, setNotice] = useState("");
  const preview = useMutation({
    mutationFn: () => apiClient.post<Preview>(path + "/preview", { ids }),
    gcTime: 0,
  });
  const [link, setLink] = useState<{ id: string; url: string; expiresAt: string }>();
  const issue = useMutation({
    mutationFn: async () => {
      const result = await apiClient.post<{ token: string; id: string; expiresAt: string }>(path, {
        studies: preview.data?.studies,
        proof: preview.data?.proof,
        previewedAt: preview.data?.previewedAt,
        reviewed,
      });
      setLink({
        id: result.id,
        expiresAt: result.expiresAt,
        url: location.origin + "/shared-studies#token=" + result.token,
      });
    },
    onSuccess: refresh,
    gcTime: 0,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiClient.post(path + "/" + encodeURIComponent(id) + "/revoke", {}),
    onSuccess: (_, id) => {
      if (id === link?.id) reset();
      setNotice("Link revoked.");
      return refresh();
    },
  });
  function reset() {
    preview.reset();
    issue.reset();
    setReviewed(false);
    setNotice("");
    setLink(undefined);
  }
  async function deliver(native: boolean) {
    if (!link) return;
    try {
      if (native) await navigator.share({ title: "Lisno project examples", url: link.url });
      else await navigator.clipboard.writeText(link.url);
      setNotice(native ? "Share menu closed." : "Link copied. Send it only to the intended recipient.");
    } catch (e) {
      if (!(e instanceof Error && e.name === "AbortError")) setNotice("Select the link and copy it manually.");
    }
  }
  const busy = preview.isPending || issue.isPending;
  return (
    <section className="case-sharing" aria-label="Share case studies">
      {items.length > 0 && (
        <>
          <h3>Share project examples</h3>
          <fieldset disabled={busy}>
            <legend>Choose up to three matching projects</legend>
            {items.map((m, i) => (
              <label key={m.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(m.id)}
                  onChange={(e) => {
                    reset();
                    setIds(e.target.checked ? [...ids, m.id] : ids.filter((id) => id !== m.id));
                  }}
                />
                {i + 1}. {m.propertyType} · {m.tier} · {m.area} sq ft
              </label>
            ))}
          </fieldset>
          {!preview.data && (
            <Button type="button" disabled={!ids.length || busy} onClick={() => preview.mutate()}>
              Preview client view
            </Button>
          )}
          {preview.data && !link && (
            <>
              <PresentationContent {...preview.data} />
              <label>
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={busy}
                  onChange={(e) => setReviewed(e.target.checked)}
                />
                I checked every photo and detail for people, names, addresses and other private information.
              </label>
              <p>Anyone with this link can see these examples for seven days, unless you revoke it earlier.</p>
              <Button type="button" disabled={!reviewed || busy} onClick={() => issue.mutate()}>
                Create link
              </Button>
            </>
          )}
          {(preview.isError || issue.isError) && (
            <p role="alert">The selection could not be shared. Refresh and review the latest examples.</p>
          )}
          {link && (
            <>
              <label>
                Client link
                <input type="text" readOnly value={link.url} onFocus={(e) => e.target.select()} />
              </label>
              <p>Expires {stamp(link.expiresAt)} IST. Copy now. The link cannot be retrieved later.</p>
              <div>
                <Button type="button" onClick={() => void deliver(false)}>
                  Copy link
                </Button>
                {typeof navigator.share === "function" && (
                  <Button type="button" onClick={() => void deliver(true)}>
                    Share link
                  </Button>
                )}
              </div>
              <a href={link.url} target="_blank" rel="noreferrer">
                Open client page in a new tab
              </a>
            </>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {history.isError && <p role="alert">Cannot load link controls. Refresh activity to retry.</p>}
      {history.data?.links.map((row) => (
        <div key={row.id}>
          <p>
            {row.count} project(s) · Created {stamp(row.issuedAt)} IST · Expires {stamp(row.expiresAt)} IST
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={revoke.isPending}
            onClick={() => revoke.mutate(row.id)}
          >
            Revoke link
          </Button>
        </div>
      ))}
      {revoke.isError && <p role="alert">Link revocation failed. Retry before assuming access has ended.</p>}
    </section>
  );
}
