const rawBodies = new WeakMap<object, string>();

export function rememberRawBody(request: object, raw: string): void {
  rawBodies.set(request, raw);
}

export function readRawBody(request: object): string | undefined {
  return rawBodies.get(request);
}
