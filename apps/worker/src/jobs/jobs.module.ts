import { Module } from '@nestjs/common';
import { PingInbox } from './ping-inbox.js';
import { PingJobController } from './ping.controller.js';
import { QStashVerifier } from './qstash-verifier.js';

@Module({
  controllers: [PingJobController],
  providers: [QStashVerifier, PingInbox],
})
export class JobsModule {}
