import { Injectable } from '@nestjs/common';

/**
 * Tests override this to observe a verified delivery.
 * The default records nothing, so a local probe cannot grow a body log.
 */
@Injectable()
export class PingInbox {
  record(_body: unknown): void {
    return undefined;
  }
}
