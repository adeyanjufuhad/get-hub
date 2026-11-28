"use client";

import { ThemeProvider } from "next-themes";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, type AdminUser } from "@/lib/api";

interface Session {
  user: AdminUser | null;
  loading: boolean;
  setUser: (u: AdminUser | null) => void;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<Session>({
  user: null,
  loading: true,
  setUser: () => {},
  signOut: async () => {},
});

export const useSession = () => useContext(SessionContext);

function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    api
      .me()
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!loading && !user && pathname !== "/login") {
      router.replace(`/login${pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : ""}`);
    }
  }, [loading, user, pathname, router]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setUser(null);
    router.replace("/login");
  }, [router]);

  return <SessionContext.Provider value={{ user, loading, setUser, signOut }}>{children}</SessionContext.Provider>;
}

function ThemeColorSync() {
  useEffect(() => {
    const apply = () => {
      const dark = document.documentElement.classList.contains("dark");
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
        m.content = dark ? "#0F1012" : "#FAF9F5";
        m.removeAttribute("media");
      });
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <ThemeColorSync />
      <SessionProvider>{children}</SessionProvider>
    </ThemeProvider>
  );
}
