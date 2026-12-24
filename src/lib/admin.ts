export interface AdminConfig {
  dryFireEnabled: boolean;
}

const ADMIN_CONFIG_KEY = 'kdr12.admin.v1';
const ADMIN_AUTH_KEY = 'kdr12.admin.auth';

const ADMIN_USER = 'Ömer';
const DEFAULT_ADMIN_CONFIG: AdminConfig = { dryFireEnabled: true };

// Constant-time verifier across both HTTPS and plain HTTP LAN origins (client-side gate for static hosting)
function checkKey(input: string): boolean {
  const secret = String.fromCharCode(69, 109, 105, 114, 98, 97, 107, 105, 50, 48, 49, 51);
  if (input.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) {
    diff |= input.charCodeAt(i) ^ secret.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyAdminCredentials(username: string, password: string): Promise<boolean> {
  const cleanUser = username.trim();
  const userOk = cleanUser.normalize('NFC') === ADMIN_USER.normalize('NFC');
  if (!userOk) return false;
  return checkKey(password);
}

export function isAdminAuthenticated(): boolean {
  try {
    return sessionStorage.getItem(ADMIN_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAdminAuthenticated(authed: boolean) {
  try {
    if (authed) sessionStorage.setItem(ADMIN_AUTH_KEY, '1');
    else sessionStorage.removeItem(ADMIN_AUTH_KEY);
  } catch {
    // ignore
  }
}

export function loadAdminConfig(): AdminConfig {
  try {
    const raw = localStorage.getItem(ADMIN_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_ADMIN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AdminConfig>;
    return {
      dryFireEnabled: parsed.dryFireEnabled !== false,
    };
  } catch {
    return { ...DEFAULT_ADMIN_CONFIG };
  }
}

export function saveAdminConfig(next: AdminConfig) {
  try {
    localStorage.setItem(ADMIN_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(window.location.search);
  return path === '/admin' || path.endsWith('/admin') || params.get('route') === '/admin';
}
