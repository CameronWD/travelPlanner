"use client";

import * as React from "react";
import { useTransition } from "react";
import { Copy, Check, RefreshCw, Trash2, Pencil, Plus, Eye } from "lucide-react";
import {
  createShareLink,
  updateShareLink,
  rotateShareLink,
  revokeShareLink,
  type ShareLinkView,
  type ShareScopeInput,
} from "@/server/actions/share";
import { scopeCaption } from "@/lib/share/view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toastRejected } from "@/components/ui/action-failure";
import { shareUrl } from "@/lib/share/share-url";
import { sharePath } from "@/lib/share/address";
import { useOrigin } from "@/lib/use-origin";
import { shareVisitsCount, shareVisitsLastOpened, shareVisitsOpenedToday, shareVisitsParts } from "@/lib/share-visits/line";

// ---------------------------------------------------------------------------
// Share links panel — one row per audience (ADR 0051).
// Label + three dials per link; money/notes/confirmations are never shared
// on any link, so no dial for them exists.
// ---------------------------------------------------------------------------

const DIALS: Array<{ key: keyof Required<ShareScopeInput>; label: string }> = [
  { key: "includeAccommodation", label: "Accommodation" },
  { key: "includeTransport", label: "Transport" },
  { key: "includeDailyPlans", label: "Daily plans" },
];

type ScopeState = Record<keyof Required<ShareScopeInput>, boolean>;

// Journal defaults off (ADR 0051 amendment) — unlike the three dials above,
// a new link doesn't get the Journal unless someone turns it on.
const FULL_SCOPE: ScopeState = {
  includeAccommodation: true,
  includeTransport: true,
  includeDailyPlans: true,
  includeJournal: false,
  showTravellers: false,
  includeContacts: false,
};

function DialChecks({
  scope,
  onChange,
  idPrefix,
}: {
  scope: ScopeState;
  onChange: (next: ScopeState) => void;
  idPrefix: string;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {DIALS.map(({ key, label }) => (
        <label key={key} htmlFor={`${idPrefix}-${key}`} className="flex items-center gap-2 text-body text-foreground">
          <input
            id={`${idPrefix}-${key}`}
            type="checkbox"
            className="size-4 accent-primary"
            checked={scope[key]}
            onChange={(e) => onChange({ ...scope, [key]: e.target.checked })}
          />
          {label}
        </label>
      ))}
    </div>
  );
}

/**
 * The Journal dial (ADR 0051 amendment): a Switch, not a checkbox, because
 * it needs helper copy under it explaining what it shares — unlike the
 * three plain-checkbox dials in `DialChecks`, which are self-explanatory.
 */
function JournalDial({
  checked,
  onChange,
  idPrefix,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  idPrefix: string;
}) {
  const id = `${idPrefix}-includeJournal`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-body text-foreground">
          Include journal
        </label>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </div>
      <p className="text-meta text-muted-foreground">
        Each day’s photos and captions, by first name
      </p>
    </div>
  );
}

/**
 * The "Contact details" dial (spec 2026-10-02 §E): each Traveller's home
 * mobile and travel number under their name on the hero. Only meaningful
 * with "Show who's going" on, so it is disabled (and treated as off) until
 * that is. Same Switch-plus-helper markup as the two dials above it.
 */
function ContactsDial({
  checked,
  onChange,
  idPrefix,
  enabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  idPrefix: string;
  enabled: boolean;
}) {
  const id = `${idPrefix}-includeContacts`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-body text-foreground">
          Contact details
        </label>
        <Switch id={id} checked={checked && enabled} onCheckedChange={onChange} disabled={!enabled} aria-label="Contact details" />
      </div>
      <p className="text-meta text-muted-foreground">
        Each traveller’s phone numbers under their name, only with “Show who’s going” on.
      </p>
    </div>
  );
}

/**
 * The "Show who's going" dial (ADR 0051 amendment 2026-09-30): matches
 * `JournalDial`'s markup exactly — a Switch plus helper copy, because it
 * shares the same need to explain what it exposes before someone flips it.
 */
function TravellersDial({
  checked,
  onChange,
  idPrefix,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  idPrefix: string;
}) {
  const id = `${idPrefix}-showTravellers`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-body text-foreground">
          Show who’s going
        </label>
        <Switch id={id} checked={checked} onCheckedChange={onChange} />
      </div>
      <p className="text-meta text-muted-foreground">
        Names and photos of everyone on the trip
      </p>
    </div>
  );
}

function CopyUrlBar({ tripName, token }: { tripName: string; token: string }) {
  const [copied, setCopied] = React.useState(false);
  const origin = useOrigin();
  return (
    <div className="flex items-center gap-2">
      <span className="min-w-0 flex-1 truncate rounded-sm border border-border px-3 py-2 font-mono text-meta text-muted-foreground">
        {`${origin}${sharePath(tripName, token)}`}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          navigator.clipboard
            .writeText(shareUrl(tripName, token))
            .then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
            .catch(() => toastRejected("Couldn’t copy the link."));
        }}
      >
        {copied ? (
          <>
            <Check className="size-4" aria-hidden="true" />
            Copied!
          </>
        ) : (
          <>
            <Copy className="size-4" aria-hidden="true" />
            Copy
          </>
        )}
      </Button>
    </div>
  );
}

const noSubscription = () => () => {};

function VisitsLine({ visits }: { visits: ShareLinkView["visits"] }) {
  const mounted = React.useSyncExternalStore(noSubscription, () => true, () => false);
  const parts = shareVisitsParts(visits);
  if (!parts) return <p data-slot="share-visits-line" className="mt-1.5 text-meta text-muted-foreground">{shareVisitsCount(visits)}</p>;
  const now = new Date();
  const lastOpened = mounted && visits.lastOpenedAt ? shareVisitsLastOpened(visits.lastOpenedAt, now) : null;
  const today = mounted && visits.lastOpenedAt ? shareVisitsOpenedToday(visits.lastOpenedAt, now) : false;
  return (
    <p data-slot="share-visits-line" className="mt-1.5 flex flex-col text-meta text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-3">
      <span className="flex items-center gap-1.5">
        <Eye className="size-3.5 shrink-0 text-coral-text" aria-hidden="true" />
        <span>
          Opened <b className="font-bold text-foreground">{parts.times}</b> by <b className="font-bold text-foreground">{parts.visitors}</b>
        </span>
      </span>
      {lastOpened ? (
        <>
          {" "}
          <span className={today ? "font-bold text-teal-text" : undefined}>{lastOpened}</span>
        </>
      ) : null}
    </p>
  );
}

function LinkRow({
  tripId,
  tripName,
  link,
  onChanged,
  onRevoked,
}: {
  tripId: string;
  tripName: string;
  link: ShareLinkView;
  onChanged: (link: ShareLinkView) => void;
  onRevoked: (id: string) => void;
}) {
  const [editing, setEditing] = React.useState(false);
  const [label, setLabel] = React.useState(link.label);
  const [scope, setScope] = React.useState<ScopeState>({
    includeAccommodation: link.includeAccommodation,
    includeTransport: link.includeTransport,
    includeDailyPlans: link.includeDailyPlans,
    includeJournal: link.includeJournal,
    showTravellers: link.showTravellers,
    includeContacts: link.includeContacts,
  });
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = React.useState<"rotate" | "revoke" | "save" | null>(null);

  function handleSave() {
    setPendingAction("save");
    startTransition(async () => {
      try {
        const result = await updateShareLink(tripId, link.id, { label, ...scope });
        if (result.success) {
          onChanged(result.link);
          setEditing(false);
          setError(null);
        } else {
          setError(result.errors.label?.[0] ?? result.errors.form?.[0] ?? "Couldn’t save this share link. Try again.");
        }
      } catch {
        // A rejected action (network, thrown server error) must behave like a
        // failed one: report via toast and leave the edit form open with
        // nothing changed, rather than crashing or hanging.
        toastRejected();
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleRotate() {
    setPendingAction("rotate");
    startTransition(async () => {
      try {
        const result = await rotateShareLink(tripId, link.id);
        if (result.success) {
          onChanged(result.link);
          setError(null);
        } else {
          setError(result.errors.form?.[0] ?? "Couldn’t rotate this share link. Try again.");
        }
      } catch {
        // Nothing is applied before the action answers, so there's nothing to
        // roll back: the old token stays and the row just reports it.
        toastRejected();
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleRevoke() {
    setPendingAction("revoke");
    startTransition(async () => {
      try {
        const result = await revokeShareLink(tripId, link.id);
        if (result.success) {
          onRevoked(link.id);
        } else {
          setError(result.errors.form?.[0] ?? "Couldn’t revoke this share link. Try again.");
        }
      } catch {
        // The row is only removed on success, so a rejected revoke keeps it.
        toastRejected();
      } finally {
        setPendingAction(null);
      }
    });
  }

  return (
    <li className="rounded-xl border border-border p-4 space-y-3">
      <div className="flex flex-col gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">{link.label}</p>
          <p className="text-meta text-muted-foreground">
            {scopeCaption(link)}
          </p>
          <VisitsLine visits={link.visits} />
        </div>
        {/* LA-140: pairs, not loose buttons — the row wraps between [Edit] and
            [Regenerate Revoke], so Revoke is never a lone orphan. Always under
            the label, so every row has one layout. */}
        <div className="flex flex-wrap gap-2">
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing((v) => !v)} disabled={isPending}>
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Button>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleRotate} loading={isPending && pendingAction === "rotate"} disabled={isPending}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Regenerate
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRevoke}
              loading={isPending && pendingAction === "revoke"}
              disabled={isPending}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Revoke
            </Button>
          </div>
        </div>
      </div>

      <CopyUrlBar tripName={tripName} token={link.token} />

      {!editing && error && <p className="text-meta text-destructive">{error}</p>}

      {editing && (
        <div className="space-y-3 rounded-xl bg-muted/30 p-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`label-${link.id}`} className="text-meta font-semibold text-muted-foreground">
              Label
            </label>
            <Input
              id={`label-${link.id}`}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={60}
            />
          </div>
          <DialChecks idPrefix={`edit-${link.id}`} scope={scope} onChange={setScope} />
          <JournalDial
            idPrefix={`edit-${link.id}`}
            checked={scope.includeJournal}
            onChange={(v) => setScope({ ...scope, includeJournal: v })}
          />
          <TravellersDial
            idPrefix={`edit-${link.id}`}
            checked={scope.showTravellers}
            onChange={(v) => setScope({ ...scope, showTravellers: v })}
          />
          <ContactsDial
            idPrefix={`edit-${link.id}`}
            checked={scope.includeContacts}
            enabled={scope.showTravellers}
            onChange={(v) => setScope({ ...scope, includeContacts: v })}
          />
          {error && <p className="text-meta text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={handleSave} loading={isPending}>
              Save
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={isPending}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

export function ShareLinksPanel({
  tripId,
  tripName,
  initialLinks,
}: {
  tripId: string;
  tripName: string;
  initialLinks: ShareLinkView[];
}) {
  const [links, setLinks] = React.useState<ShareLinkView[]>(initialLinks);
  const [creating, setCreating] = React.useState(false);
  const [newLabel, setNewLabel] = React.useState("");
  const [newScope, setNewScope] = React.useState<ScopeState>(FULL_SCOPE);
  const [createError, setCreateError] = React.useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCreate() {
    startTransition(async () => {
      try {
        const result = await createShareLink(tripId, { label: newLabel, ...newScope });
        if (result.success) {
          setLinks((prev) => [...prev, result.link]);
          setCreating(false);
          setNewLabel("");
          setNewScope(FULL_SCOPE);
          setCreateError(null);
        } else {
          setCreateError(result.errors.label?.[0] ?? "Couldn’t create a share link. Try again.");
        }
      } catch {
        // A rejected action (network, thrown server error) must behave like a
        // failed one: report via toast and leave the create form open with
        // nothing changed, rather than crashing or hanging.
        toastRejected();
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display text-body font-bold tracking-tight text-foreground">
          Share links
        </h3>
        <Button type="button" variant="outline" size="sm" onClick={() => setCreating((v) => !v)}>
          <Plus className="size-4" aria-hidden="true" />
          New share link
        </Button>
      </div>

      <p className="max-w-reading text-meta text-muted-foreground">
        One link per audience: each read-only, each scoped. Costs, notes and
        booking confirmations are never shared, whatever the dials.
      </p>

      {creating && (
        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-link-label" className="text-meta font-semibold text-muted-foreground">
              Label
            </label>
            <Input
              id="new-link-label"
              placeholder="e.g. Mum & Dad"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              maxLength={60}
            />
          </div>
          <DialChecks idPrefix="new-link" scope={newScope} onChange={setNewScope} />
          <JournalDial
            idPrefix="new-link"
            checked={newScope.includeJournal}
            onChange={(v) => setNewScope({ ...newScope, includeJournal: v })}
          />
          <TravellersDial
            idPrefix="new-link"
            checked={newScope.showTravellers}
            onChange={(v) => setNewScope({ ...newScope, showTravellers: v })}
          />
          <ContactsDial
            idPrefix="new-link"
            checked={newScope.includeContacts}
            enabled={newScope.showTravellers}
            onChange={(v) => setNewScope({ ...newScope, includeContacts: v })}
          />
          {createError && <p className="text-meta text-destructive">{createError}</p>}
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={handleCreate} loading={isPending}>
              Create
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setCreating(false)} disabled={isPending}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {links.length === 0 && !creating ? (
        <p className="max-w-reading text-meta text-muted-foreground">
          No share links yet. Create one to give family or friends a read-only
          view of the itinerary.
        </p>
      ) : (
        <ul className="space-y-3">
          {links.map((link) => (
            <LinkRow
              key={link.id}
              tripId={tripId}
              tripName={tripName}
              link={link}
              onChanged={(next) => setLinks((prev) => prev.map((l) => (l.id === next.id ? next : l)))}
              onRevoked={(id) => setLinks((prev) => prev.filter((l) => l.id !== id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
