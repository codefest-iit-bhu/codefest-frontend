const authPaths = new Set([
  "/login", "/signup", "/verifyemail", "/backend_redirect", "/setpassword",
]);

export function safeReturnTo(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  try {
    const origin = "https://codefest.invalid";
    const destination = new URL(value, origin);
    const pathname = decodeURIComponent(destination.pathname);
    if (
      destination.origin !== origin ||
      pathname.startsWith("//") ||
      /[\\\x00-\x1f\x7f]/.test(pathname) ||
      /[\\\x00-\x20\x7f]/.test(value) ||
      authPaths.has(pathname.replace(/\/+$/, "").toLowerCase())
    ) {
      return null;
    }
    return destination.pathname + destination.search + destination.hash;
  } catch {
    return null;
  }
}

export function authUrl(path, { returnTo, referralCode, email } = {}) {
  const params = new URLSearchParams();
  const destination = safeReturnTo(returnTo);
  if (destination && destination !== "/") params.set("returnTo", destination);
  if (referralCode) params.set("referralCode", referralCode);
  if (email) params.set("email", email);
  return params.size ? `${path}?${params}` : path;
}

export function loginUrlFor({ pathname, search, hash }) {
  const current = safeReturnTo(pathname + search + hash);
  if (current) return authUrl("/login", { returnTo: current });

  const params = new URLSearchParams(search);
  return authUrl("/login", {
    returnTo: params.get("returnTo"),
    referralCode: params.get("referralCode"),
  });
}
