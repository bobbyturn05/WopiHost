import { HttpModule } from '@nestjs/axios';
import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { XMLParser } from 'fast-xml-parser';

import { DiscoveryService } from './discovery.service';
import { DISCOVERY_LOGGER, DISCOVERY_OPTIONS, DISCOVERY_PARSER } from './discovery.tokens';

const discoveryOptionsProvider = {
  provide: DISCOVERY_OPTIONS,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({
    url: config.getOrThrow<string>('office.discoveryUrl'),
    zone: config.getOrThrow<string>('office.discoveryZone'),
    allowedOrigins: new Set(
      config.getOrThrow<string[]>('office.allowedOrigins').map((origin) => new URL(origin).origin),
    ),
  }),
};

@Module({
  imports: [HttpModule],
  providers: [
    discoveryOptionsProvider,
    {
      provide: DISCOVERY_PARSER,
      useFactory: () => new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '',
        parseAttributeValue: false,
      }),
    },
    {
      provide: DISCOVERY_LOGGER,
      useFactory: () => new Logger(DiscoveryService.name),
    },
    DiscoveryService,
  ],
  exports: [DiscoveryService]
})
export class DiscoveryModule {}
