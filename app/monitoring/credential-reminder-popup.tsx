"use client";

import { useEffect, useMemo, useState } from "react";

import type { CredentialReminderStatus } from "./shared";
import { formatDate } from "./shared";

type Props = {
  reminder: CredentialReminderStatus | null;
};

const STORAGE_PREFIX = "kiwoom-credential-reminder-dismissed";

function buildStorageKey(reminder: CredentialReminderStatus) {
  return `${STORAGE_PREFIX}:${reminder.expiresAt ?? "unknown"}`;
}

export function CredentialReminderPopup({ reminder }: Props) {
  const [open, setOpen] = useState(false);

  const storageKey = useMemo(
    () => (reminder ? buildStorageKey(reminder) : null),
    [reminder],
  );

  useEffect(() => {
    if (!reminder || !storageKey || !reminder.isReminderWindow) {
      setOpen(false);
      return;
    }

    const dismissedOn = window.localStorage.getItem(storageKey);
    if (dismissedOn === reminder.today) {
      setOpen(false);
      return;
    }

    setOpen(true);
  }, [reminder, storageKey]);

  if (!reminder || !reminder.isReminderWindow || !open) {
    return null;
  }

  const title = reminder.isExpired
    ? "Kiwoom key renewal required"
    : "Kiwoom key renewal reminder";

  const body = reminder.isExpired
    ? `The Kiwoom app key and secret key reached the configured expiry date on ${formatDate(reminder.expiresAt)}. Renew the credentials and update .env before the next nightly run.`
    : `The Kiwoom app key and secret key will expire on ${formatDate(reminder.expiresAt)}. Prepare the renewed credentials now so nightly collection does not stop.`;

  const secondary = reminder.isExpired
    ? `${Math.abs(reminder.daysUntilExpiry ?? 0)} day(s) past expiry`
    : `${reminder.daysUntilExpiry ?? "-"} day(s) remaining`;

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog-panel reminder-panel" role="dialog" aria-modal="true" aria-labelledby="kiwoom-reminder-title">
        <div className="dialog-header">
          <div>
            <p className="eyebrow">Credential reminder</p>
            <h3 id="kiwoom-reminder-title">{title}</h3>
            <small>Service: {reminder.service}</small>
          </div>
          <button
            className="dialog-close"
            type="button"
            onClick={() => {
              if (storageKey) {
                window.localStorage.setItem(storageKey, reminder.today);
              }
              setOpen(false);
            }}
          >
            Dismiss today
          </button>
        </div>
        <div className="reminder-copy">
          <strong>{secondary}</strong>
          <p>{body}</p>
          <p>
            Issued {formatDate(reminder.issuedAt)} · Expires {formatDate(reminder.expiresAt)}
          </p>
        </div>
      </div>
    </div>
  );
}
