"use client";

import { useEffect, useState } from "react";
import { refreshSession } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { User } from "@/lib/types";

export function initialsOf(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "GH"
  );
}

/**
 * The user's profile photo, or their initials on their avatar colour when there is
 * no photo (or it fails to load). Retries once after refreshing an expired access
 * cookie so /api/v1/users/:id/avatar doesn't disappear after 15 minutes idle.
 */
export function UserAvatar({
  user,
  className,
}: {
  user: Pick<User, "full_name" | "avatar_color" | "avatar_url">;
  className?: string;
}) {
  const rawUrl = user.avatar_url || "";
  const [state, setState] = useState<{ url: string; retried: boolean; failed: boolean }>({
    url: rawUrl,
    retried: false,
    failed: false,
  });

  useEffect(() => {
    if (state.url !== rawUrl) {
      setState({ url: rawUrl, retried: false, failed: false });
    }
  }, [rawUrl, state.url]);

  const active = state.url === rawUrl ? state : { url: rawUrl, retried: false, failed: false };
  const imgSrc =
    rawUrl && !active.failed
      ? active.retried
        ? `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}_r=1`
        : rawUrl
      : "";

  async function handleError() {
    if (!rawUrl) return;
    if (!active.retried && rawUrl.startsWith("/api/v1/")) {
      const ok = await refreshSession();
      if (ok) {
        setState({ url: rawUrl, retried: true, failed: false });
        return;
      }
    }
    setState({ url: rawUrl, retried: true, failed: true });
  }

  return (
    <span
      translate="no"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden font-bold text-white",
        className
      )}
      style={{ backgroundColor: user.avatar_color || "#EA580C" }}
    >
      {imgSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={imgSrc}
          src={imgSrc}
          alt=""
          width={256}
          height={256}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => {
            void handleError();
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        initialsOf(user.full_name)
      )}
    </span>
  );
}
