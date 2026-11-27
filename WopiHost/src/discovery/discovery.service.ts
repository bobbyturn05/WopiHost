import { HttpService } from '@nestjs/axios';
import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { XMLParser } from 'fast-xml-parser';
import { firstValueFrom } from 'rxjs';
import { DISCOVERY_LOGGER, DISCOVERY_OPTIONS, DISCOVERY_PARSER } from './discovery.tokens';
import type { DiscoveryOptions, DiscoveryState, OfficeProofKey } from './discovery.types';
import { getActionUrl, isDiscoveryReady, parseDiscovery } from './discovery.utils';

@Injectable()
export class DiscoveryService implements OnModuleInit, OnModuleDestroy {
  private state: DiscoveryState = { actions: [] };
  private refreshTimer?: NodeJS.Timeout;
  private refreshPromise?: Promise<void>;

  constructor(
    private readonly http: HttpService,
    @Inject(DISCOVERY_OPTIONS) private readonly options: DiscoveryOptions,
    @Inject(DISCOVERY_PARSER) private readonly parser: XMLParser,
    @Inject(DISCOVERY_LOGGER) private readonly logger: Logger,
  ) {}

  async onModuleInit(): Promise<void> {
    let refreshed = false;
    try {
      await this.refresh();
      refreshed = true;
    } catch {
      this.logger.warn('Initial Office discovery failed; the service will retry in one minute');
    }

    this.scheduleRefresh(refreshed ? 12 * 60 * 60 * 1000 : 60 * 1000);
  }

  onModuleDestroy(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
  }

  private scheduleRefresh(delay: number): void {
    this.refreshTimer = setTimeout(async () => {
      let refreshed = false;
      try {
        await this.refresh();
        refreshed = true;
      } catch {
        this.logger.warn('Office discovery refresh failed; keeping the last valid discovery data');
      }

      this.scheduleRefresh(refreshed ? 12 * 60 * 60 * 1000 : 5 * 60 * 1000);
    }, delay);
    this.refreshTimer.unref();
  }

  async refresh(): Promise<void> {
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = this.fetchDiscovery();
    try {
      await this.refreshPromise;
    } finally {
      this.refreshPromise = undefined;
    }
  }

  private async fetchDiscovery(): Promise<void> {
    try {
      const response = await firstValueFrom(
        this.http.get<string>(this.options.url, {
          timeout: 15000,
          responseType: 'text',
          maxContentLength: 5 * 1024 * 1024,
          maxBodyLength: 5 * 1024 * 1024,
          maxRedirects: 0,
        }),
      );
      this.state = parseDiscovery(response.data, this.options.zone, this.parser);
    } catch (error) {
      if (error instanceof InternalServerErrorException) throw error;
      throw new ServiceUnavailableException('Unable to retrieve Office discovery information');
    }
  }

  get isReady(): boolean {
    return isDiscoveryReady(this.state);
  }

  getActionUrl(extension: string, mode: 'view' | 'edit'): string {
    return getActionUrl(this.state, this.options.allowedOrigins, extension, mode);
  }

  getProofKeys(): { current?: OfficeProofKey; old?: OfficeProofKey } {
    return { current: this.state.currentProofKey, old: this.state.oldProofKey };
  }
}
