import { useCallback } from 'react';
import { usePathname, useRouter, type Href } from 'expo-router';

export function useRouteBack() {
  const router = useRouter();
  const pathname = usePathname();

  return useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    const parentSegments = pathname.split('/').filter(Boolean).slice(0, -1);
    const parentPath = parentSegments.length ? `/${parentSegments.join('/')}` : '/';
    router.replace(parentPath as Href);
  }, [pathname, router]);
}
