import AsyncStorage from '@react-native-async-storage/async-storage';

const CRASH_STORAGE_KEY = 'outing:telemetry:crashes';
const MAX_CRASHES = 30;
const MAX_PERF_SAMPLES = 200;

export interface CrashRecord {
  timestamp: string;
  name: string;
  message: string;
  stack?: string;
  context?: Record<string, string>;
}

export interface PerfSample {
  name: string;
  durationMs: number;
  ok: boolean;
  timestamp: number;
}

const crashBuffer: CrashRecord[] = [];
const perfBuffer: PerfSample[] = [];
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

export function recordPerf(name: string, durationMs: number, ok = true): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  perfBuffer.push({
    name,
    durationMs: Math.round(durationMs),
    ok,
    timestamp: Date.now(),
  });
  if (perfBuffer.length > MAX_PERF_SAMPLES) {
    perfBuffer.shift();
  }
}

export function getPerfSummary(): Record<string, { count: number; p50: number; p95: number; errors: number }> {
  const grouped = new Map<string, PerfSample[]>();
  for (const sample of perfBuffer) {
    const list = grouped.get(sample.name) ?? [];
    list.push(sample);
    grouped.set(sample.name, list);
  }

  const summary: Record<string, { count: number; p50: number; p95: number; errors: number }> = {};
  for (const [name, samples] of grouped.entries()) {
    const sorted = samples.map((s) => s.durationMs).sort((a, b) => a - b);
    const p50 = sorted[Math.floor((sorted.length - 1) * 0.5)] ?? 0;
    const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)] ?? 0;
    const errors = samples.filter((s) => !s.ok).length;
    summary[name] = { count: samples.length, p50, p95, errors };
  }
  return summary;
}

export async function getRecordedCrashes(): Promise<CrashRecord[]> {
  if (crashBuffer.length > 0) return [...crashBuffer];
  try {
    const raw = await AsyncStorage.getItem(CRASH_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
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
