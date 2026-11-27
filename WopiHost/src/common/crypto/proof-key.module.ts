import { Module } from '@nestjs/common';
import { ClockModule } from '../time/clock';
import { DiscoveryModule } from '../../discovery/discovery.module';
import { ProofKeyService } from './proof-key.service';

@Module({
  imports: [ClockModule, DiscoveryModule],
  providers: [ProofKeyService],
  exports: [ProofKeyService],
})
export class ProofKeyModule {}
