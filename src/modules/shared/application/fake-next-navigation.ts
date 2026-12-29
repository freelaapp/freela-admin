/**
 * `next/navigation` de mentira para testes: o endereço é o do jsdom (`window.location`), e
 * `router.replace` faz `useSearchParams` mudar na hora, como no Next.
 * Uso: `vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"))`.
 */
import { useSyncExternalStore } from "react";
import { vi } from "vitest";

const listeners = new Set<() => void>();

export const replace = vi.fn((href: string, _options?: { scroll: boolean }) => {
  window.history.replaceState(null, "", href);
  listeners.forEach((fn) => fn());
});

const router = { replace, push: vi.fn(), refresh: vi.fn() };

export const useRouter = () => router;
export const usePathname = () => window.location.pathname;
export function useSearchParams() {
  const query = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => window.location.search,
  );
  return new URLSearchParams(query);
}
