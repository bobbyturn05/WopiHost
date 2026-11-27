import { Module } from '@nestjs/common';
import { DiscoveryModule } from '../discovery/discovery.module';
import { ProofKeyService } from '../common/crypto/proof-key.service';
import { StorageModule } from '../storage/storage.module';
import { TokensModule } from '../tokens/tokens.module';
import { LocksModule } from '../locks/locks.module';
import { WopiController } from './wopi.controller';
import { WopiService } from './wopi.service';
import { FileIdentitiesModule } from '../file-identities/file-identities.module';
import { WopiAuthService } from './wopi-auth.service';
import { ClockModule } from '../common/time/clock';

@Module({
  imports: [DiscoveryModule, StorageModule, TokensModule, LocksModule, FileIdentitiesModule, ClockModule],
  controllers: [WopiController],
  providers: [WopiService, WopiAuthService, ProofKeyService],
})
export class WopiModule {}
