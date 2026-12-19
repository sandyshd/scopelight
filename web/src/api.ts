export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const ORG_KEY = "scopelight.orgId";

function headers(extra: Record<string, string> = {}) {
  const h: Record<string, string> = { "x-requested-with": "scopelight", ...extra };
  const org = localStorage.getItem(ORG_KEY);
  if (org) h["x-org-id"] = org;
  return h;
}

async function handle<T>(res: Response): Promise<T> {
  if (res.status === 401 && !location.pathname.startsWith("/login")) {
    window.dispatchEvent(new Event("scopelight:unauthorized"));
  }
  const ct = res.headers.get("content-type") ?? "";
  const body = ct.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) throw new ApiError(res.status, (body && body.error) || res.statusText);
  return body as T;
}

export const api = {
  get: <T>(url: string) => fetch(url, { headers: headers(), credentials: "same-origin" }).then((r) => handle<T>(r)),
  post: <T>(url: string, data?: unknown) =>
    fetch(url, { method: "POST", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(data ?? {}) }).then((r) => handle<T>(r)),
  put: <T>(url: string, data: unknown) =>
    fetch(url, { method: "PUT", headers: headers({ "content-type": "application/json" }), body: JSON.stringify(data) }).then((r) => handle<T>(r)),
  del: <T>(url: string) => fetch(url, { method: "DELETE", headers: headers() }).then((r) => handle<T>(r)),
  upload: <T>(url: string, form: FormData) => fetch(url, { method: "POST", headers: headers(), body: form }).then((r) => handle<T>(r)),
  /** Download a file through fetch so the org header is sent, then save it. */
  download: async (url: string, fallbackName: string) => {
    const res = await fetch(url, { headers: headers() });
    if (!res.ok) {
      const b = await res.json().catch(() => ({}));
      throw new ApiError(res.status, b.error ?? res.statusText);
    }
    const blob = await res.blob();
    const cd = res.headers.get("content-disposition") ?? "";
    const m = cd.match(/filename="([^"]+)"/);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = m ? decodeURIComponent(m[1]) : fallbackName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

export interface User {
  id: number;
  email: string;
  name: string;
  role: "PLATFORM_ADMIN" | "MERCHANT_ADMIN" | "MERCHANT_USER" | "AUDITOR";
  orgId: number | null;
  orgName: string | null;
}

export interface Ref {
  id: number;
  title?: string;
}

export interface Paged<T> {
  total: number;
  page: number;
  pageSize: number;
  items: T[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any> & { id: number; archived: boolean };

export const ROLE_LABEL: Record<User["role"], string> = {
  PLATFORM_ADMIN: "Platform admin",
  MERCHANT_ADMIN: "Merchant admin",
  MERCHANT_USER: "Merchant user",
  AUDITOR: "Auditor (read only)",
};

export const fmtDate = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");
export const fmtDateTime = (v: unknown) => (v ? new Date(String(v)).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");
