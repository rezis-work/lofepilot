import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Receiver } from '@upstash/qstash';

@Injectable()
export class QStashVerifier {
  constructor(private readonly config: ConfigService) {}

  async verify(signature: string | undefined, body: string): Promise<void> {
    const currentSigningKey = this.config.get<string>('QSTASH_CURRENT_SIGNING_KEY');
    const nextSigningKey = this.config.get<string>('QSTASH_NEXT_SIGNING_KEY');
    if (!currentSigningKey || !nextSigningKey) {
      throw new ServiceUnavailableException(
        'QSTASH_CURRENT_SIGNING_KEY and QSTASH_NEXT_SIGNING_KEY are required to verify a delivery',
      );
    }
    if (!signature) {
      throw new UnauthorizedException('missing Upstash-Signature');
    }

    const receiver = new Receiver({
      currentSigningKey,
      nextSigningKey,
      devMode: false,
    });
    try {
      await receiver.verify({ signature, body });
    } catch {
      throw new UnauthorizedException('invalid Upstash-Signature');
    }
  }
}
