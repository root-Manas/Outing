import { Dimensions, Platform } from 'react-native';

declare const global: typeof globalThis & { ErrorUtils?: any };

type Listener = () => void;

const MAX_LOG_ENTRIES = 1000;
const MAX_NETWORK_ENTRIES = 300;

const LEVEL_RANK = {
  debug: 0,
  log: 1,
  info: 2,
  lifecycle: 2,
  nav: 2,
  network: 2,
  warn: 3,
  error: 4,
} as const;

export type LogLevel = keyof typeof LEVEL_RANK;

export interface LogEntry {
  seq: number;
  level: LogLevel;
  message: string;
  timestamp: string;
  stack?: string;
}

export interface NetworkEntry {
  seq: number;
  method: string;
  url: string;
  status: number | null;
  duration: number;
  timestamp: string;
  ok: boolean;
  error?: string;
}

const { width, height } = Dimensions.get('window');

class DevLoggerImpl {
  private initialized = false;
  private paused = false;
  private minLevel: LogLevel = 'debug';
  private listeners = new Set<Listener>();
  private entries: LogEntry[] = [];
  private networkEntries: NetworkEntry[] = [];
  private seq = 0;
  private sessionId = '';
  private originalErrorHandler: ((error: any, isFatal?: boolean) => void) | null = null;

  private originalConsole = {
    log: console.log,
    warn: console.warn,
    error: console.error,
    info: console.info,
    debug: console.debug,
  };

  private originalFetch: typeof global.fetch | null = null;

  init() {
    if (this.initialized || !__DEV__) return;
    this.initialized = true;
    this.sessionId = `s${Date.now().toString(36)}`;
    this.hookConsole();
    this.interceptFetch();
    this.hookGlobalError();
    this.capture(
      'lifecycle',
      [
        `Dev session ${this.sessionId}`,
        `${Platform.OS} ${String(Platform.Version)} ${Math.round(width)}x${Math.round(height)}`,
      ],
      true,
    );
  }

  destroy() {
    console.log = this.originalConsole.log;
    console.info = this.originalConsole.info;
    console.warn = this.originalConsole.warn;
    console.error = this.originalConsole.error;
    console.debug = this.originalConsole.debug;
    if (this.originalFetch) {
      global.fetch = this.originalFetch;
    }
    if (this.originalErrorHandler && global.ErrorUtils?.setGlobalHandler) {
      global.ErrorUtils.setGlobalHandler(this.originalErrorHandler);
    }
    this.listeners.clear();
    this.initialized = false;
  }

  setPaused(value: boolean) {
    this.paused = value;
    this.capture('lifecycle', [`Logger ${value ? 'paused' : 'resumed'}`], true);
    this.notify();
  }

  togglePaused() {
    this.setPaused(!this.paused);
    return this.paused;
  }

  isPaused() {
    return this.paused;
  }

  setMinLevel(level: LogLevel) {
    this.minLevel = level;
    this.capture('lifecycle', [`Min log level set to ${level}`], true);
    this.notify();
  }

  getMinLevel() {
    return this.minLevel;
  }

  logNavigation(from: string, to: string) {
    this.capture('nav', [`${from} -> ${to}`]);
  }

  logLifecycle(event: string) {
    this.capture('lifecycle', [event]);
  }

  getEntries() {
    return this.entries;
  }

  getNetworkEntries() {
    return this.networkEntries;
  }

  getSessionId() {
    return this.sessionId;
  }

  getCounts() {
    const counts: Record<LogLevel, number> = {
      debug: 0,
      log: 0,
      info: 0,
      warn: 0,
      error: 0,
      nav: 0,
      network: 0,
      lifecycle: 0,
    };
    this.entries.forEach((entry) => {
      counts[entry.level] += 1;
    });
    return counts;
  }

  getSnapshot() {
    return {
      sessionId: this.sessionId,
      createdAt: new Date().toISOString(),
      paused: this.paused,
      minLevel: this.minLevel,
      logs: this.entries,
      network: this.networkEntries,
      counts: this.getCounts(),
    };
  }

  getSnapshotText() {
    return JSON.stringify(this.getSnapshot(), null, 2);
  }

  clear() {
    this.entries = [];
    this.networkEntries = [];
    this.capture('lifecycle', ['Logs cleared'], true);
    this.notify();
  }

  clearLogsOnly() {
    this.entries = [];
    this.capture('lifecycle', ['Logs cleared'], true);
    this.notify();
  }

  clearNetworkOnly() {
    this.networkEntries = [];
    this.capture('lifecycle', ['Network logs cleared'], true);
    this.notify();
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private shouldCapture(level: LogLevel) {
    return LEVEL_RANK[level] >= LEVEL_RANK[this.minLevel];
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  private capture(level: LogLevel, args: unknown[], force = false) {
    if (!force) {
      if (this.paused && level !== 'error') return;
      if (!this.shouldCapture(level)) return;
    }
    const message = args.map((arg) => this.serializeArg(arg)).join(' ').slice(0, 3000);
    const entry: LogEntry = {
      seq: ++this.seq,
      level,
      message,
      timestamp: new Date().toISOString(),
      ...(level === 'error' ? { stack: new Error().stack?.split('\n').slice(3, 10).join('\n') } : {}),
    };
    this.entries = [entry, ...this.entries].slice(0, MAX_LOG_ENTRIES);
    this.notify();
  }

  private serializeArg(arg: unknown): string {
    if (arg instanceof Error) {
      return `${arg.name}: ${arg.message}\n${arg.stack || ''}`;
    }
    if (typeof arg === 'string') {
      return arg;
    }
    if (typeof arg === 'object' && arg !== null) {
      try {
        return JSON.stringify(arg, null, 2);
      } catch {
        return String(arg);
      }
    }
    return String(arg);
  }

  private hookConsole() {
    console.log = (...args) => {
      this.originalConsole.log(...args);
      this.capture('log', args);
    };
    console.info = (...args) => {
      this.originalConsole.info(...args);
      this.capture('info', args);
    };
    console.warn = (...args) => {
      this.originalConsole.warn(...args);
      this.capture('warn', args);
    };
    console.error = (...args) => {
      this.originalConsole.error(...args);
      this.capture('error', args);
    };
    console.debug = (...args) => {
      this.originalConsole.debug(...args);
      this.capture('debug', args);
    };
  }

  private hookGlobalError() {
    const errorUtils = global.ErrorUtils;
    if (!errorUtils?.getGlobalHandler || !errorUtils?.setGlobalHandler) return;
    this.originalErrorHandler = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
      const prefix = isFatal ? 'Unhandled fatal JS error:' : 'Unhandled JS error:';
      this.capture('error', [prefix, error], true);
      if (this.originalErrorHandler) {
        this.originalErrorHandler(error, isFatal);
      }
    });
  }

  private toUrl(input: RequestInfo | URL) {
    if (typeof input === 'string') return input;
    if (input instanceof URL) return input.toString();
    return (input as Request).url || 'unknown-url';
  }

  private shouldTrackNetworkUrl(url: string) {
    if (!url || url === 'unknown-url') return false;
    const lower = url.toLowerCase();
    if (lower.startsWith('file:') || lower.startsWith('blob:') || lower.startsWith('data:')) return false;
    if (!(lower.startsWith('http://') || lower.startsWith('https://'))) return false;
    return true;
  }

  private interceptFetch() {
    if (typeof global.fetch !== 'function') return;
    this.originalFetch = global.fetch.bind(global);
    const self = this;

    global.fetch = (async function (input: RequestInfo | URL, init?: RequestInit) {
      const url = self.toUrl(input);
      const track = self.shouldTrackNetworkUrl(url);
      const method = init?.method?.toUpperCase() || 'GET';
      const start = Date.now();
      const netEntry: NetworkEntry = {
        seq: ++self.seq,
        method,
        url,
        status: null,
        duration: 0,
        timestamp: new Date().toISOString(),
        ok: false,
      };

      try {
        const response = await self.originalFetch!(input as RequestInfo, init);
        if (!track) return response;
        netEntry.status = response.status;
        netEntry.duration = Date.now() - start;
        netEntry.ok = response.ok;
        self.networkEntries = [netEntry, ...self.networkEntries].slice(0, MAX_NETWORK_ENTRIES);
        self.capture(
          'network',
          [`${method} ${response.status} ${netEntry.duration}ms ${url.slice(0, 220)}`],
          false,
        );
        self.notify();
        return response;
      } catch (err: any) {
        if (!track) throw err;
        netEntry.duration = Date.now() - start;
        netEntry.error = err?.message || 'Network error';
        self.networkEntries = [netEntry, ...self.networkEntries].slice(0, MAX_NETWORK_ENTRIES);
        self.capture(
          'network',
          [`${method} FAILED ${netEntry.duration}ms ${url.slice(0, 220)} ${netEntry.error}`],
          false,
        );
        self.notify();
        throw err;
      }
    }) as typeof fetch;
  }
}

export const DevLogger = new DevLoggerImpl();
