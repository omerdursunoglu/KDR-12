const WELCOME_AUTH_KEY = 'kdr12.welcome.auth';

// Constant-time verifier across both HTTPS and plain HTTP LAN origins (client-side gate for static hosting)
function checkWelcomeKey(input: string): boolean {
  const secret = String.fromCharCode(
    75,
    65,
    68,
    304,
    82,
    78,
    65,
    90,
    69,
    78,
    304,
    78,
    65,
    83,
    76,
    73,
    54,
    48,
  );
  const normalized = input.trim().normalize('NFC');
  if (normalized.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < secret.length; i++) {
    diff |= normalized.charCodeAt(i) ^ secret.charCodeAt(i);
  }
  return diff === 0;
}

export function verifyWelcomePassword(password: string): boolean {
  return checkWelcomeKey(password);
}

export function isWelcomeAuthenticated(): boolean {
  try {
    return sessionStorage.getItem(WELCOME_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWelcomeAuthenticated(authed: boolean): void {
  try {
    if (authed) sessionStorage.setItem(WELCOME_AUTH_KEY, '1');
    else sessionStorage.removeItem(WELCOME_AUTH_KEY);
  } catch {
    // ignore
  }
}
