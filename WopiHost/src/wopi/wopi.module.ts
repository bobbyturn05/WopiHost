import { Module } from '@nestjs/common';
import { ProofKeyModule } from '../common/crypto/proof-key.module';
import { StorageModule } from '../storage/storage.module';
import { TokensModule } from '../tokens/tokens.module';
import { LocksModule } from '../locks/locks.module';
import { WopiController } from './wopi.controller';
import { WopiService } from './wopi.service';
import { FileIdentitiesModule } from '../file-identities/file-identities.module';
import { WopiAuthService } from './wopi-auth.service';

@Module({
  imports: [ProofKeyModule, StorageModule, TokensModule, LocksModule, FileIdentitiesModule],
  controllers: [WopiController],
  providers: [WopiService, WopiAuthService],
})
export class WopiModule {}
