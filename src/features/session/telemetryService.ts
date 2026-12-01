import AsyncStorage from '@react-native-async-storage/async-storage';

const CRASH_STORAGE_KEY = 'outing:telemetry:crashes';
const MAX_CRASHES = 30;

interface CrashRecord {
  timestamp: string;
  name: string;
  message: string;
  stack?: string;
  context?: Record<string, string>;
}

const crashBuffer: CrashRecord[] = [];
let globalHandlersInstalled = false;

function redactPii(value: string): string {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\+?\d[\d\s\-()]{7,}\d/g, '[redacted-phone]');
}

export function recordCrash(error: unknown, context?: Record<string, string>): void {
  const err = error instanceof Error ? error : new Error(String(error ?? 'Unknown error'));
  const entry: CrashRecord = {
    timestamp: new Date().toISOString(),
    name: err.name || 'Error',
    message: redactPii(err.message || 'Unknown error').slice(0, 500),
    stack: err.stack ? redactPii(err.stack).slice(0, 1500) : undefined,
    context,
  };

  crashBuffer.push(entry);
  if (crashBuffer.length > MAX_CRASHES) {
    crashBuffer.shift();
  }

  void AsyncStorage.setItem(CRASH_STORAGE_KEY, JSON.stringify(crashBuffer)).catch(() => {});
}

export function installGlobalErrorHandlers(): void {
  if (globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  const errorUtils = (globalThis as {
    ErrorUtils?: {
      getGlobalHandler?: () => (err: unknown, isFatal?: boolean) => void;
      setGlobalHandler?: (handler: (err: unknown, isFatal?: boolean) => void) => void;
    };
  }).ErrorUtils;

  if (errorUtils?.setGlobalHandler) {
    const previous = errorUtils.getGlobalHandler?.();
    errorUtils.setGlobalHandler((err: unknown, isFatal?: boolean) => {
      recordCrash(err, { isFatal: String(Boolean(isFatal)), source: 'globalErrorHandler' });
      previous?.(err, isFatal);
    });
  }
}
