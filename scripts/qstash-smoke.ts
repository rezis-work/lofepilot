import { Client } from '@upstash/qstash';
import { QSTASH_LOCAL_DEV } from '@lifepilot/worker/qstash-local';
import { redact, reportAndExit } from './fail.js';

const baseUrl = process.env['QSTASH_URL'] ?? QSTASH_LOCAL_DEV.url;
const token = process.env['QSTASH_TOKEN'] ?? QSTASH_LOCAL_DEV.token;
const target = process.env['QSTASH_TARGET_URL'] ?? 'http://host.docker.internal:3001/jobs/ping';

const client = new Client({
  token,
  baseUrl,
  devMode: false,
});

try {
  const published = await client.publishJSON({
    url: target,
    body: { probe: 'b1.3' },
    retries: 0,
  });
  const deadline = Date.now() + 20_000;
  let lastState = 'CREATED';
  let lastError = '';
  while (Date.now() < deadline) {
    const page = await client.logs({ messageIds: [published.messageId] });
    const latest = page.logs[0];
    if (latest) {
      lastState = latest.state;
      lastError = latest.error ?? '';
      if (latest.state === 'DELIVERED') {
        console.log(`QStash delivered ${published.messageId} to the worker ping endpoint.`);
        process.exit(0);
      }
      if (latest.state === 'ERROR' || latest.state === 'FAILED') {
        break;
      }
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 250);
    });
  }
  throw new Error(
    `QStash did not deliver ${published.messageId} (${lastState})${lastError ? `: ${lastError}` : ''}`,
  );
} catch (error) {
  if (error instanceof Error) {
    error.message = redact(error.message);
  }
  reportAndExit(error);
}
