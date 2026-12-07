import { useEffect, useState } from 'react';

export type AppRuntime = 'android' | 'desktop-tauri' | 'web';
export type ScreenTier = 'compact-phone' | 'standard-phone' | 'large-phone' | 'tablet' | 'desktop';

export interface PlatformInfo {
  runtime: AppRuntime;
  isNativeAndroid: boolean;
  isDesktopApp: boolean;
  isMobileUI: boolean;
  screenTier: ScreenTier;
  viewportWidth: number;
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).Capacitor?.isNativePlatform?.());
}

export function isTauriDesktop(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).__TAURI__ || (window as any).__TAURI_INTERNALS__);
}

export function getAppRuntime(): AppRuntime {
  if (isCapacitorNative()) return 'android';
  if (isTauriDesktop()) return 'desktop-tauri';
  return 'web';
}

export function getScreenTier(width: number): ScreenTier {
  if (width <= 380) return 'compact-phone';
  if (width <= 430) return 'standard-phone';
  if (width <= 600) return 'large-phone';
  if (width <= 900) return 'tablet';
  return 'desktop';
}

export function getPlatformSnapshot(): PlatformInfo {
  const runtime = getAppRuntime();
  const isNativeAndroid = runtime === 'android';
  const isDesktopApp = runtime === 'desktop-tauri';
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const screenTier = getScreenTier(viewportWidth);

  // Native Android app always uses Mobile UI; Tauri Desktop uses Desktop UI unless resized narrow;
  // Web browser switches cleanly at 900px so tablets/foldables & phones get mobile layout.
  const isMobileUI = isNativeAndroid || (!isDesktopApp && viewportWidth <= 900) || (isDesktopApp && viewportWidth <= 768);

  return {
    runtime,
    isNativeAndroid,
    isDesktopApp,
    isMobileUI,
    screenTier,
    viewportWidth
  };
}

export function usePlatformInfo(): PlatformInfo {
  const [info, setInfo] = useState<PlatformInfo>(getPlatformSnapshot);

  useEffect(() => {
    const update = () => {
      const next = getPlatformSnapshot();
      setInfo((prev) => {
        if (
          prev.runtime === next.runtime &&
          prev.isMobileUI === next.isMobileUI &&
          prev.screenTier === next.screenTier &&
          prev.viewportWidth === next.viewportWidth
        ) {
          return prev;
        }
        return next;
      });
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return info;
}
