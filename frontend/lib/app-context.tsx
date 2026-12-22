'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api';
import { BRAND } from './site';

export interface SessionUser {
  id: string;
  email: string;
  name?: string | null;
  avatarUrl?: string | null;
  role: string;
  authProvider?: string | null;
  isActive?: boolean;
  createdAt?: string | null;
  providerId?: string | null;
  permissions: string[];
  roles?: any[];
  regions?: { id: string; name: string; color?: string | null }[];
  guideProfile?: { type?: "OFFICIAL" | "FREELANCE" | null } | null;
  driverProfile?: { type?: "COMPANY" | "FREELANCE" | "PROVIDER" | null; licenseNumber?: string | null } | null;
  provider?: { id: string; name: string; isCompany?: boolean | null } | null;
}

const ROLE_DEFAULT_ROUTES: Record<string, string> = {
  DRIVER: "/driver/dashboard",
  TOUR_GUIDE: "/tour-guide/dashboard",
  ADMIN: "/dashboard",
  OFFICE: "/dashboard",
  TRANSPORT_PROVIDER: "/transport-provider/dashboard",
  HOTEL: "/hotel/dashboard",
  TOURIST: "/my-bookings",
};

export function getDefaultRoute(role: string): string {
  return ROLE_DEFAULT_ROUTES[role] ?? "/dashboard";
}

export type ThemeMode = 'light' | 'dark';

export interface CompanyBrand {
  id?: string;
  name?: string | null;
  shortName?: string | null;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  tripadvisorUrl?: string | null;
  facebookUrl?: string | null;
  facebookContactUrl?: string | null;
  youtubeUrl?: string | null;
  tiktokUrl?: string | null;
  instagramUrl?: string | null;
  whatsappUrl?: string | null;
}

interface AppContextValue {
  user: SessionUser | null;
  company: CompanyBrand | null;
  loading: boolean;
  theme: ThemeMode;
  toggleTheme: () => void;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (redirect?: string) => void;
  logout: () => void;
  refreshProfile: () => Promise<void>;
  refreshCompany: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AppContext = createContext<AppContextValue>({
  user: null,
  company: null,
  loading: true,
  theme: 'light',
  toggleTheme: () => {},
  login: async () => {},
  loginWithGoogle: () => {},
  logout: () => {},
  refreshProfile: async () => {},
  refreshCompany: async () => {},
  hasPermission: () => false,
});

export function AppProvider({
  children,
  initialCompany = null,
  initialTheme = 'dark',
}: {
  children: React.ReactNode;
  initialCompany?: CompanyBrand | null;
  initialTheme?: ThemeMode;
}) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [company, setCompany] = useState<CompanyBrand | null>(initialCompany);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const seenBrandsRef = useRef<string[]>([BRAND]);

  useEffect(() => {
    const storedTheme = localStorage.getItem('booking.theme');
    if (storedTheme === 'dark' || storedTheme === 'light') {
      setTheme(storedTheme);
      document.cookie = `booking.theme=${storedTheme}; path=/; max-age=31536000; samesite=lax`;
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
  }, [theme]);

  const fetchProfile = useCallback(async (): Promise<void> => {
    try {
      const { data } = await api.get('/auth/profile');
      setUser(data);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchCompany = useCallback(async (): Promise<void> => {
    try {
      const { data } = await api.get('/company-profile');
      setCompany(data ?? null);
    } catch {
      setCompany(null);
    }
  }, []);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    if (user) {
      void fetchCompany();
      return;
    }

    let cancelled = false;
    api
      .get('/company-profile/public')
      .then(({ data }) => {
        if (!cancelled) setCompany(data ?? null);
      })
      .catch(() => {
        if (!cancelled) setCompany(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, fetchCompany]);

  useEffect(() => {
    if (!company || typeof document === "undefined") return;
    const nextBrand = company.shortName?.trim() || BRAND;
    // Always keep the favicon on the square PNG endpoint (never the wide logo).
    // Version by logo URL only so browsers pick up a newly uploaded logo; the
    // server-rendered links stay on the stable /site-icon?size=... URLs.
    const logoVersion = encodeURIComponent(company.logoUrl?.trim() || "default");
    const iconHref = (size: "192" | "512") =>
      `/site-icon?size=${size}&v=${logoVersion}`;
    const brandSeen = seenBrandsRef.current.includes(nextBrand);
    if (!brandSeen) seenBrandsRef.current.push(nextBrand);

    const syncBrand = () => {
      let title = document.title;
      for (const brand of seenBrandsRef.current) {
        if (brand && brand !== nextBrand && title.includes(brand)) {
          title = title.split(brand).join(nextBrand);
        }
      }
      const pipeIndex = title.lastIndexOf(" | ");
      if (pipeIndex !== -1) {
        const tail = title.slice(pipeIndex + 3);
        if (tail && tail.length <= 60 && !tail.includes(" | ")) {
          title = `${title.slice(0, pipeIndex + 3)}${nextBrand}`;
        }
      } else {
        const dashIndex = title.indexOf(" — ");
        if (dashIndex > 0 && dashIndex <= 60) {
          title = `${nextBrand}${title.slice(dashIndex)}`;
        }
      }
      if (title !== document.title) document.title = title;

      const links = Array.from(
        document.querySelectorAll<HTMLLinkElement>(
          'link[rel="icon"], link[rel="shortcut icon"]',
        ),
      );
      if (links.length === 0) {
        const link = document.createElement("link");
        link.rel = "icon";
        link.href = iconHref("192");
        link.type = "image/png";
        link.sizes = "192x192";
        document.head.appendChild(link);
      } else {
        for (const link of links) {
          const isLarge = (link.getAttribute("sizes") || "").startsWith("512");
          link.href = iconHref(isLarge ? "512" : "192");
          link.type = "image/png";
        }
      }
      const appleLinks = Array.from(
        document.querySelectorAll<HTMLLinkElement>(
          'link[rel="apple-touch-icon"]',
        ),
      );
      if (appleLinks.length === 0) {
        const link = document.createElement("link");
        link.rel = "apple-touch-icon";
        link.href = iconHref("192");
        document.head.appendChild(link);
      } else {
        for (const link of appleLinks) link.href = iconHref("192");
      }
    };

    syncBrand();
    const timer = window.setTimeout(syncBrand, 300);
    return () => window.clearTimeout(timer);
  }, [company]);

  const login = async (email: string, password: string) => {
    await api.post('/auth/login', { email, password });
    await fetchProfile();
  };

  const loginWithGoogle = (redirect?: string) => {
    const target = redirect ?? window.location.pathname;
    window.location.href = `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/auth/google?redirect=${encodeURIComponent(target)}`;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Cookie has already expired — still log out on the client.
    }
    setUser(null);
    router.push('/login');
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      localStorage.setItem('booking.theme', next);
      document.cookie = `booking.theme=${next}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  };

  const hasPermission = (permission: string) => {
    if (!user) return false;
    return user.role === 'ADMIN' || user.permissions?.includes(permission);
  };

  const value = useMemo(
    () => ({
      user,
      company,
      loading,
      theme,
      toggleTheme,
      login,
      loginWithGoogle,
      logout,
      refreshProfile: fetchProfile,
      refreshCompany: fetchCompany,
      hasPermission,
    }),
    [user, company, loading, theme, fetchProfile, fetchCompany],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => useContext(AppContext);
