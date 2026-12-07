import { DynamicModule, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AppConfig } from '@hamdam/config';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { RequestIdMiddleware } from './common/request-id.middleware';
import { HealthController } from './health/health.controller';
import { FilesController } from './files/files.controller';
import { TelegramController } from './telegram/telegram.controller';
import { SocialAccountsController } from './social-accounts/social-accounts.controller';
import { DemoController } from './demo/demo.controller';
import { InfraModule } from './infra.module';
import { DomainErrorFilter } from './common/domain-error.filter';
import { PackagesModule } from './packages/packages.module';

@Module({})
export class AppModule implements NestModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [InfraModule.forRoot(config), PackagesModule],
      controllers: [
        HealthController,
        FilesController,
        TelegramController,
        SocialAccountsController,
        ...(config.DEMO_MODE ? [DemoController] : []),
      ],
      providers: [
        { provide: APP_FILTER, useClass: AllExceptionsFilter },
        { provide: APP_FILTER, useClass: DomainErrorFilter },
      ],
    };
  }

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
