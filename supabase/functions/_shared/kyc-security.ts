const DEFAULT_ALLOWED_ORIGINS = [
  "https://rocyinter.com",
  "https://www.rocyinter.com",
  "https://rocyinter.github.io",
];

function allowedOrigins(): Set<string> {
  const configured = Deno.env.get("ROCYINTER_ALLOWED_ORIGINS");
  const values = [
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(configured ? configured.split(",") : []),
  ].map((value) => value.trim()).filter(Boolean);
  return new Set(values);
}

export function isAllowedOrigin(req: Request): boolean {
  const origin = req.headers.get("Origin");
  return !origin || allowedOrigins().has(origin);
}

export function corsHeadersFor(req: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const origin = req.headers.get("Origin");
  if (origin && allowedOrigins().has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}