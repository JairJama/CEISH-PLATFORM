import { useAuthStore } from '../store/authStore';

// Cliente HTTP único: mantiene las cookies y normaliza errores NestJS/Vite.
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const session = useAuthStore.getState().currentUser;
  const response = await fetch(path, { credentials: 'same-origin', ...init });
  if (response.status === 401 && session &&
    path.startsWith('/api/') && path !== '/api/auth/login' && path !== '/api/auth/register' &&
    useAuthStore.getState().currentUser === session) {
    useAuthStore.getState().logout();
  }
  return response;
}

export async function apiErrorMessage(response: Response, fallback?: string): Promise<string> {
  const body = await response.json().catch(() => ({}));
  const payload = body as { message?: string | string[]; error?: string };
  const message = Array.isArray(payload.message)
    ? payload.message.join('. ')
    : payload.message;
  return message ?? payload.error ?? fallback ?? `Error ${response.status}`;
}

/** Error de la API que conserva el código HTTP para distinguir el motivo. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** `true` cuando el servidor rechazó la acción porque el estado ya avanzó. */
export function isStaleStateError(cause: unknown): boolean {
  return cause instanceof ApiError && (cause.status === 404 || cause.status === 409 || cause.status === 410);
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    throw new ApiError(
      await apiErrorMessage(response, `Error ${response.status} en ${path}`),
      response.status,
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>(path);
}
