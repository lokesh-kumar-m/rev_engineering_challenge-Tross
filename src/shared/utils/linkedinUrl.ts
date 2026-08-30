const PROFILE_PATH = /\/in\/([^/?#]+)/;
const HANDLE_PATTERN = /^[\w\-%.]+$/;

export const toPublicIdentifier = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (!trimmed.includes('/') && HANDLE_PATTERN.test(trimmed)) {
    return decodeURIComponent(trimmed).toLowerCase();
  }

  const withProtocol = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  if (!parsed.hostname.toLowerCase().endsWith('linkedin.com')) return null;

  const handle = PROFILE_PATH.exec(parsed.pathname)?.[1];
  if (!handle || !HANDLE_PATTERN.test(handle)) return null;

  return decodeURIComponent(handle).toLowerCase();
};
