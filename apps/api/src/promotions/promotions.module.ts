import { Global, Module } from '@nestjs/common';
import { PaymentGatewayRegistry } from '../marketplace/payment-gateway';
import { FarmRankingService } from './farm-ranking.service';
import { PromotionAnalyticsService } from './promotion-analytics.service';
import { PromotionCampaignService } from './promotion-campaign.service';
import { PromotionsController } from './promotions.controller';
import { TokenPurchaseService } from './token-purchase.service';
import { TokenWalletService } from './token-wallet.service';

@Global()
@Module({
  controllers: [PromotionsController],
  providers: [
    PaymentGatewayRegistry,
    TokenWalletService,
    TokenPurchaseService,
    PromotionCampaignService,
    PromotionAnalyticsService,
    FarmRankingService,
  ],
  exports: [
    TokenWalletService,
    TokenPurchaseService,
    PromotionCampaignService,
    PromotionAnalyticsService,
    FarmRankingService,
  ],
})
export class PromotionsModule {}
