"use client";

import { Download, Monitor, Smartphone, Tablet } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Avatar, Badge, Card, ErrorNote, PageHeader, Segmented, Skeleton, StatTile } from "@/components/ui";
import { api, type OnlinePayload } from "@/lib/api";
import { ago, num, pageName } from "@/lib/format";

const DEVICE_ICON = { mobile: Smartphone, tablet: Tablet, desktop: Monitor } as const;

type Filter = "all" | "users" | "guests";

export default function OnlinePage() {
  const [data, setData] = useState<OnlinePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(() => {
    api
      .online()
      .then((d) => {
        setData(d);
        setNow(Date.now());
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load visitors."));
  }, []);

  useEffect(() => {
    load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 15_000);
    return () => window.clearInterval(t);
  }, [load]);

  const visitors = (data?.visitors ?? []).filter((v) => (filter === "all" ? true : filter === "users" ? v.user_id : !v.user_id));
  const mobile = data?.visitors.filter((v) => v.device !== "desktop").length ?? 0;
  const installed = data?.visitors.filter((v) => v.installed).length ?? 0;

  return (
    <>
      <PageHeader title="Online now" subtitle="Everyone with GET Hub open in the last 2 minutes. Refreshes every 15 seconds." />
      {error && (
        <div className="mb-4">
          <ErrorNote message={error} onRetry={load} />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="On the site" live value={data?.total ?? "–"} />
        <StatTile label="Signed-in students" value={data?.signed_in ?? "–"} />
        <StatTile label="Guests" value={data?.guests ?? "–"} detail="Not signed in" />
        <StatTile label="On phones & tablets" value={data ? mobile : "–"} detail={data ? `${num(installed)} using the installed app` : undefined} />
      </div>

      <Card
        className="mt-3"
        title={`${num(visitors.length)} ${filter === "guests" ? "guests" : filter === "users" ? "students" : "visitors"}`}
        action={
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "users", label: "Students" },
              { value: "guests", label: "Guests" },
            ]}
          />
        }
        bodyClassName="px-0 sm:px-0"
      >
        {!data ? (
          <div className="px-5">
            <Skeleton className="h-48" />
          </div>
        ) : visitors.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[var(--text-muted)]">Nobody here right now. Check back in a minute.</p>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {visitors.map((v) => {
              const DeviceIcon = DEVICE_ICON[v.device] ?? Monitor;
              return (
                <li key={v.visitor_tag + (v.user_id ?? "")} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  {v.user_id ? (
                    <Avatar name={v.full_name} color={v.avatar_color} url={v.avatar_url} className="h-9 w-9" />
                  ) : (
                    <Avatar name="?" color="#9A978E" className="h-9 w-9" />
                  )}
                  <div className="min-w-0 flex-1">
                    {v.user_id ? (
                      <Link href={`/users/${v.user_id}`} className="block truncate text-sm font-semibold hover:underline">
                        {v.full_name}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-semibold text-[var(--text-secondary)]">
                        Guest <span className="font-mono text-xs font-normal text-[var(--text-muted)]">#{v.visitor_tag}</span>
                      </p>
                    )}
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {v.user_id ? `${v.department} · ` : ""}
                      {pageName(v.path)}
                    </p>
                  </div>
                  <div className="hidden shrink-0 items-center gap-2 sm:flex">
                    {v.installed && (
                      <Badge tone="accent">
                        <Download className="h-3 w-3" aria-hidden="true" />
                        App
                      </Badge>
                    )}
                    <Badge>
                      <DeviceIcon className="h-3 w-3" aria-hidden="true" />
                      {v.device}
                    </Badge>
                  </div>
                  <div className="w-[112px] shrink-0 text-right text-xs text-[var(--text-muted)]">
                    <p className="text-[var(--text-secondary)]">{ago(v.last_seen_at, now)}</p>
                    <p title="First visit from this browser">first seen {ago(v.first_seen_at, now)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
