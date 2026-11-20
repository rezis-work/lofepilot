import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { Client } from '@upstash/qstash';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { installRawBodyParser } from '../src/jobs/raw-body-parser.js';
import { PingInbox } from '../src/jobs/ping-inbox.js';
import { QSTASH_LOCAL_DEV } from '../src/jobs/qstash-local.js';

describe('QStash dev server', () => {
  const seen: unknown[] = [];
  let app: NestFastifyApplication | undefined;
  let qstash: StartedTestContainer | undefined;
  let qstashBaseUrl = '';
  let workerPort = 0;
  const previousCurrent = process.env['QSTASH_CURRENT_SIGNING_KEY'];
  const previousNext = process.env['QSTASH_NEXT_SIGNING_KEY'];

  beforeAll(async () => {
    process.env['QSTASH_CURRENT_SIGNING_KEY'] = QSTASH_LOCAL_DEV.currentSigningKey;
    process.env['QSTASH_NEXT_SIGNING_KEY'] = QSTASH_LOCAL_DEV.nextSigningKey;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PingInbox)
      .useValue({
        record(body: unknown): void {
          seen.push(body);
        },
      })
      .compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    installRawBodyParser(app);
    await app.listen(0, '0.0.0.0');
    workerPort = Number(new URL(await app.getUrl()).port);

    const serviceUrl =
      process.env['GITHUB_ACTIONS'] === 'true' ? process.env['QSTASH_URL'] : undefined;
    if (serviceUrl) {
      qstashBaseUrl = serviceUrl.replace(/\/$/, '');
    } else {
      qstash = await new GenericContainer('public.ecr.aws/upstash/qstash:latest')
        .withCommand(['qstash', 'dev'])
        .withExposedPorts(8080)
        .withExtraHosts([{ host: 'host.docker.internal', ipAddress: 'host-gateway' }])
        .withWaitStrategy(Wait.forLogMessage(/development server/i))
        .start();
      qstashBaseUrl = `http://127.0.0.1:${String(qstash.getMappedPort(8080))}`;
    }
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await qstash?.stop();
    restore('QSTASH_CURRENT_SIGNING_KEY', previousCurrent);
    restore('QSTASH_NEXT_SIGNING_KEY', previousNext);
  });

  it('delivers a signed ping to the worker', async () => {
    if (qstashBaseUrl.length === 0) {
      throw new Error('QStash dev server did not start');
    }
    const client = new Client({
      token: QSTASH_LOCAL_DEV.token,
      baseUrl: qstashBaseUrl,
      devMode: false,
    });
    await client.publishJSON({
      url: `http://host.docker.internal:${String(workerPort)}/jobs/ping`,
      body: { probe: 'b1.3' },
      retries: 0,
    });

    const deadline = Date.now() + 20_000;
    while (seen.length === 0 && Date.now() < deadline) {
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
    }

    expect(seen).toEqual([{ probe: 'b1.3' }]);
  }, 30_000);
});

function restore(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = value;
  }
}
