import { Controller, HttpCode, Post, Req } from '@nestjs/common';
import { PingInbox } from './ping-inbox.js';
import { QStashVerifier } from './qstash-verifier.js';
import { readRawBody } from './raw-body.js';

interface DeliveryRequest {
  headers: {
    'upstash-signature'?: string | string[];
  };
  body: unknown;
}

/**
 * Minimal signed-delivery probe. The job framework, retries, and DLQ are B4.2.
 */
@Controller('jobs')
export class PingJobController {
  constructor(
    private readonly verifier: QStashVerifier,
    private readonly inbox: PingInbox,
  ) {}

  @Post('ping')
  @HttpCode(200)
  async ping(@Req() request: DeliveryRequest): Promise<{ status: 'ok'; job: 'ping' }> {
    const header = request.headers['upstash-signature'];
    const signature = Array.isArray(header) ? header[0] : header;
    await this.verifier.verify(signature, readRawBody(request) ?? '');
    this.inbox.record(request.body);
    return { status: 'ok', job: 'ping' };
  }
}
