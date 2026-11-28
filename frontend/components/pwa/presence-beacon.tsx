"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useAuth } from "@/components/providers";
import { api } from "@/lib/api";
import { isInstalledApp } from "@/lib/pwa";

const VISITOR_KEY = "gethub:visitor-id";
const INTERVAL_MS = 60_000;

function visitorId(): string | null {
  try {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = `v_${crypto.randomUUID().replace(/-/g, "")}`;
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/**
 * Tells the API this browser has the site open, so the admin console can show who is
 * online, daily visitors and popular pages. Sends one ping per page view and one a
 * minute while the tab is visible; nothing while it's hidden.
 */
export function PresenceBeacon() {
  const pathname = usePathname();
  const { user, loading, refreshUser } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const refreshingRef = useRef(false);

  const send = useRef(async (pageView: boolean) => {
    if (document.visibilityState !== "visible") return;
    const id = visitorId();
    if (!id) return;
    try {
      const res = await api.presence({
        visitor_id: id,
        path: pathRef.current || "/",
        installed: isInstalledApp(),
        page_view: pageView,
      });
      // The 15-minute access cookie expired while the student sat on one page:
      // refresh it so they keep showing as signed in.
      if (!res.signed_in && userRef.current && !refreshingRef.current) {
        refreshingRef.current = true;
        await refreshUser().finally(() => {
          refreshingRef.current = false;
        });
      }
    } catch {
      // Analytics must never interrupt studying.
    }
  });

  // One page view per route change, once we know whether the student is signed in.
  useEffect(() => {
    if (loading) return;
    void send.current(true);
  }, [pathname, loading]);

  useEffect(() => {
    const timer = window.setInterval(() => void send.current(false), INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void send.current(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
