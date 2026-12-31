import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookingExpiryService } from './booking-expiry.service';
import { BookingsService } from './bookings.service';
import { ExperienceSlotsService } from './experience-slots.service';
import { FinanceService } from './finance.service';
import { GroupAvailabilityService } from './group-availability.service';
import { GroupCheckoutService } from './group-checkout.service';
import {
  AdminBookingsController,
  AdminFeatureSettingsController,
  CustomerMarketplaceController,
  CustomerProfileController,
  FinanceController,
  OwnerMarketplaceController,
  PublicMarketplaceController,
  QrOperationsController,
} from './marketplace.controller';
import { PaymentGatewayRegistry } from './payment-gateway';
import { CustomerPhase3Controller, OwnerGroupProgramsController } from './phase3.controller';
import { Phase3Service } from './phase3.service';

@Module({
  imports: [AuthModule],
  controllers: [
    PublicMarketplaceController,
    OwnerMarketplaceController,
    CustomerMarketplaceController,
    CustomerProfileController,
    QrOperationsController,
    FinanceController,
    AdminFeatureSettingsController,
    AdminBookingsController,
    CustomerPhase3Controller,
    OwnerGroupProgramsController,
  ],
  providers: [
    ExperienceSlotsService,
    PaymentGatewayRegistry,
    BookingExpiryService,
    BookingsService,
    FinanceService,
    GroupAvailabilityService,
    GroupCheckoutService,
    Phase3Service,
  ],
  exports: [
    ExperienceSlotsService,
    BookingExpiryService,
    BookingsService,
    FinanceService,
    GroupAvailabilityService,
    GroupCheckoutService,
    PaymentGatewayRegistry,
  ],
})
export class MarketplaceModule {}
