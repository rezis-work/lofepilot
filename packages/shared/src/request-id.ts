/** Opaque correlation token. Generated values are UUIDs from `crypto.randomUUID()`. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/**
 * Accept a caller-supplied id, or mint one. Invalid values are replaced so a
 * request cannot inject a header or a multi-line log field.
 */
export function resolveRequestId(
  header: string | readonly string[] | undefined,
  generate: () => string = () => crypto.randomUUID(),
): string {
  const candidate = typeof header === 'string' ? header : header?.[0];
  if (typeof candidate === 'string' && REQUEST_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return generate();
}

/** Path of the request, without the query string. */
export function requestInstance(url: string | undefined): string | undefined {
  if (!url) {
    return undefined;
  }
  const path = url.split('?')[0];
  if (!path || !path.startsWith('/')) {
    return undefined;
  }
  return path;
}
