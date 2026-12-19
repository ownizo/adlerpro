// Reject requests from Singapore and India using Netlify's trusted GeoIP context.
// Missing geolocation is allowed so a lookup failure cannot take the site offline.
// No country cookie, client-controlled header or user-agent override is used.
const BLOCKED_COUNTRIES = new Set(["SG", "IN"]);

export default function geoBlock(request, context) {
  const country = context.geo?.country?.code?.toUpperCase();
  if (!BLOCKED_COUNTRIES.has(country)) return;

  return new Response(request.method === "HEAD" ? null : "Access denied.", {
    status: 403,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Site-wide, before other user-defined inline edge functions.
// Do not cache country-specific denials or alter allowed requests.
export const config = { path: "/*", onError: "bypass" };
