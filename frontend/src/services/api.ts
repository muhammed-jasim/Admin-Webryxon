import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';

/**
 * API client — ported from the ERP `services/api.js` patterns (axios instance,
 * refresh queue, Render cold-start retry), with one deliberate deviation:
 * the access token lives only in memory and the refresh token is an HttpOnly
 * cookie set by the backend (never localStorage).
 */

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';
const COLD_START_TIMEOUT_MS = 60000;
const COLD_START_RETRY_DELAYS_MS = [1500, 3000, 5000];
const COLD_START_RETRY_STATUSES = new Set([502, 503, 504]);

const ACCESS_TOKEN_STORAGE_KEY = 'webryxon_admin_access';

function loadStoredAccessToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

let accessToken: string | null = loadStoredAccessToken();
let onSessionExpired: (() => void) | null = null;

export function hasStoredAccessToken(): boolean {
  return Boolean(accessToken);
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
  try {
    if (token) localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function registerSessionExpiredCallback(callback: (() => void) | null): void {
  onSessionExpired = callback;
}

const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: COLD_START_TIMEOUT_MS,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Bare client for the refresh call itself (no interceptors, no retry loop).
const bareClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: COLD_START_TIMEOUT_MS,
  withCredentials: true,
});

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
  _coldStartRetryCount?: number;
}

let refreshPromise: Promise<string> | null = null;

function isAuthEndpoint(url: string | undefined): boolean {
  if (!url) return false;
  return (
    url.includes('/auth/login') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/password/') ||
    url.includes('/auth/invite/')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isColdStartRetryable(error: AxiosError): boolean {
  const config = error.config as RetryableConfig | undefined;
  if (!config || config._retry) return false;
  if (axios.isCancel(error) || error.code === 'ERR_CANCELED') return false;
  if (!error.response) return true;
  return COLD_START_RETRY_STATUSES.has(error.response.status);
}

api.interceptors.request.use((config) => {
  const hasAuthHeader =
    typeof config.headers?.get === 'function'
      ? Boolean(config.headers.get('Authorization'))
      : Boolean((config.headers as Record<string, string> | undefined)?.Authorization);
  if (accessToken && !hasAuthHeader) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetryableConfig | undefined;

    if (original && isColdStartRetryable(error)) {
      const retryCount = Number(original._coldStartRetryCount || 0);
      if (retryCount < COLD_START_RETRY_DELAYS_MS.length) {
        original._coldStartRetryCount = retryCount + 1;
        await sleep(COLD_START_RETRY_DELAYS_MS[retryCount]);
        return api(original);
      }
    }

    const status = error.response?.status;
    if (
      status === 401 &&
      original &&
      !original._retry &&
      !isAuthEndpoint(original.url)
    ) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = bareClient
            .post('/auth/refresh/')
            .then((res) => {
              const newAccess = res.data.access as string;
              setAccessToken(newAccess);
              return newAccess;
            })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const newAccess = await refreshPromise;
        original.headers.Authorization = `Bearer ${newAccess}`;
        return api(original);
      } catch {
        setAccessToken(null);
        if (onSessionExpired) onSessionExpired();
        return Promise.reject(error);
      }
    }
    return Promise.reject(error);
  }
);

export type WakeStatus = 'ready' | 'degraded' | 'unreachable';

function getApiRootUrl(): string {
  const trimmed = API_BASE_URL.replace(/\/+$/, '');
  return trimmed.replace(/\/v\d+$/, '');
}

/** Wake the Render web service (/api/ping/) and PostgreSQL DB (/api/health/) and report status. */
export async function wakeBackendWithStatus(): Promise<WakeStatus> {
  const root = getApiRootUrl();
  try {
    await axios.get(`${root}/ping/`, { timeout: COLD_START_TIMEOUT_MS });
  } catch {
    return 'unreachable';
  }
  try {
    const res = await axios.get(`${root}/health/`, { timeout: COLD_START_TIMEOUT_MS });
    return res.status === 200 ? 'ready' : 'degraded';
  } catch {
    return 'degraded';
  }
}

/** Silently wake the web service (/api/ping/) and database (/api/health/). */
export function wakeBackend(): void {
  void wakeBackendWithStatus();
}

export function extractErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Record<string, unknown> | undefined;
    if (data) {
      if (typeof data.detail === 'string') return data.detail;
      const first = Object.values(data).flat()[0];
      if (typeof first === 'string') return first;
    }
    if (!error.response) {
      return 'Server is still waking up or unreachable. Please try again.';
    }
  }
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}

export default api;
