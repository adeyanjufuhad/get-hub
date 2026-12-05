"use client";

import { Heart, MessageCircle, TriangleAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useAuth } from "@/components/providers";
import { cn } from "@/lib/cn";
import { APP_NAME, FEEDBACK_WHATSAPP_NUMBER } from "@/lib/config";

type Kind = "complaint" | "commendation";

const AREAS = [
  "Notes",
  "Tests & mock exams",
  "Practice questions",
  "Progress",
  "Account & login",
  "App speed",
  "Something else",
] as const;

const MAX_LENGTH = 1500;

export function FeedbackForm() {
  const { user } = useAuth();
  const ids = useId();
  const [kind, setKind] = useState<Kind>("complaint");
  const [area, setArea] = useState<string>(AREAS[0]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [showError, setShowError] = useState(false);

  // Fill in the name of a signed-in student; they can still change it.
  useEffect(() => {
    if (user?.full_name) setName((n) => n || user.full_name);
  }, [user]);

  const trimmed = message.trim();
  const lines = [
    `*${APP_NAME} ${kind === "complaint" ? "complaint" : "commendation"}*`,
    `About: ${area}`,
    name.trim() ? `From: ${name.trim()}` : null,
    "",
    trimmed,
  ].filter((l): l is string => l !== null);
  const href = `https://wa.me/${FEEDBACK_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;

  function onSend(e: React.MouseEvent<HTMLAnchorElement>) {
    if (!trimmed) {
      e.preventDefault();
      setShowError(true);
      document.getElementById(`${ids}-message`)?.focus();
    }
  }

  const isComplaint = kind === "complaint";

  return (
    <div className="mt-6 rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-6">
      <fieldset>
        <legend className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">What would you like to send?</legend>
        <div className="grid grid-cols-2 gap-2">
          <KindButton
            selected={isComplaint}
            onClick={() => setKind("complaint")}
            icon={<TriangleAlert className="h-5 w-5" aria-hidden="true" />}
            title="Complaint"
            hint="Report a problem"
          />
          <KindButton
            selected={!isComplaint}
            onClick={() => setKind("commendation")}
            icon={<Heart className="h-5 w-5" aria-hidden="true" />}
            title="Commendation"
            hint="Say what you like"
          />
        </div>
      </fieldset>

      <label htmlFor={`${ids}-area`} className="mt-5 block text-xs font-semibold text-[var(--text-secondary)]">
        {isComplaint ? "Where is the problem?" : "What are you commending?"}
      </label>
      <select
        id={`${ids}-area`}
        value={area}
        onChange={(e) => setArea(e.target.value)}
        className="mt-1.5 min-h-[48px] w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-base text-[var(--text-primary)] sm:text-sm"
      >
        {AREAS.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>

      <label htmlFor={`${ids}-name`} className="mt-5 block text-xs font-semibold text-[var(--text-secondary)]">
        Your name <span className="font-normal text-[var(--text-muted)]">(optional)</span>
      </label>
      <input
        id={`${ids}-name`}
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoComplete="name"
        className="mt-1.5 min-h-[48px] w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-base text-[var(--text-primary)] sm:text-sm"
      />

      <label htmlFor={`${ids}-message`} className="mt-5 block text-xs font-semibold text-[var(--text-secondary)]">
        {isComplaint ? "What went wrong?" : "Your message"}
      </label>
      <textarea
        id={`${ids}-message`}
        value={message}
        onChange={(e) => {
          setMessage(e.target.value);
          if (showError && e.target.value.trim()) setShowError(false);
        }}
        rows={6}
        maxLength={MAX_LENGTH}
        aria-invalid={showError || undefined}
        aria-describedby={`${ids}-hint`}
        placeholder={
          isComplaint
            ? "Tell us what happened, which page you were on, and what phone you use."
            : "Tell us what helped you, or what you enjoyed."
        }
        className={cn(
          "mt-1.5 w-full resize-y rounded-[12px] border bg-[var(--bg-canvas)] px-3 py-2.5 text-base leading-relaxed text-[var(--text-primary)] sm:text-sm",
          showError ? "border-[var(--danger)]" : "border-[var(--border-hairline)]"
        )}
      />
      <p id={`${ids}-hint`} className="mt-1 flex justify-between gap-2 text-xs">
        <span className={showError ? "text-[var(--danger)]" : "text-[var(--text-muted)]"}>
          {showError ? "Please write a message first." : "WhatsApp opens with this message ready to send."}
        </span>
        <span className="tabular shrink-0 text-[var(--text-muted)]">
          {message.length}/{MAX_LENGTH}
        </span>
      </p>

      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onSend}
        className="pressable mt-5 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#25D366] px-4 text-sm font-semibold text-[#0B2A17] hover:opacity-90"
      >
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
        Send on WhatsApp
      </a>
    </div>
  );
}

function KindButton({
  selected,
  onClick,
  icon,
  title,
  hint,
}: {
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "pressable flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-[16px] border px-3 py-2.5 text-left",
        selected
          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
          : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
      )}
    >
      {icon}
      <span className="text-sm font-semibold text-[var(--text-primary)]">{title}</span>
      <span className="text-xs text-[var(--text-muted)]">{hint}</span>
    </button>
  );
}
