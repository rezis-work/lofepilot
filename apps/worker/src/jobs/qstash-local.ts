/**
 * Published credentials for the QStash development server's default user.
 * https://upstash.com/docs/qstash/howto/local-development
 *
 * Local development and tests only. Staging and production take QStash
 * values from the platform secret store. These are not deployed credentials.
 */
export const QSTASH_LOCAL_DEV = {
  url: 'http://127.0.0.1:8080',
  token: 'eyJVc2VySUQiOiJkZWZhdWx0VXNlciIsIlBhc3N3b3JkIjoiZGVmYXVsdFBhc3N3b3JkIn0=',
  currentSigningKey: 'sig_7kYjw48mhY7kAjqNGcy6cr29RJ6r',
  nextSigningKey: 'sig_5ZB6DVzB1wjE8S6rZ7eenA8Pdnhs',
} as const;
