import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  AdminBookingsQuery,
  adminBookingsQuerySchema,
  AdminFinancePaymentsQuery,
  adminFinancePaymentsQuerySchema,
  AdminFinancePayoutsQuery,
  adminFinancePayoutsQuerySchema,
  AdminFinanceReceivablesQuery,
  adminFinanceReceivablesQuerySchema,
  AdminFinanceRefundsQuery,
  adminFinanceRefundsQuerySchema,
  AdminFinanceSearchPageQuery,
  adminFinanceSearchPageQuerySchema,
  AdminPartnerFinanceDetailQuery,
  adminPartnerFinanceDetailQuerySchema,
  AdminPlatformRevenueQuery,
  adminPlatformRevenueQuerySchema,
  AdminReviewsQuery,
  adminReviewsQuerySchema,
  CancelBookingRequest,
  cancelBookingSchema,
  ConfirmSandboxPaymentRequest,
  CollectArrivalPaymentRequest,
  collectArrivalPaymentSchema,
  confirmSandboxPaymentSchema,
  CreateAvailabilitySlotRequest,
  createAvailabilitySlotSchema,
  CreateBulkAvailabilitySlotsRequest,
  createBulkAvailabilitySlotsSchema,
  CreateBookingRequest,
  createBookingReviewSchema,
  CreateBookingReviewRequest,
  createBookingSchema,
  CreateExperienceRequest,
  createExperienceSchema,
  CreateManualRefundRequest,
  createManualRefundSchema,
  CreatePayoutRequest,
  createPayoutSchema,
  CustomerBookingsQuery,
  customerBookingsQuerySchema,
  DelegateAdminPermissionRequest,
  delegateAdminPermissionSchema,
  DeletePartnerCommercialOverrideRequest,
  deletePartnerCommercialOverrideSchema,
  ModerateBookingReviewRequest,
  moderateBookingReviewSchema,
  OpsQrBookingsQuery,
  opsQrBookingsQuerySchema,
  OwnerBookingsQuery,
  ownerBookingsQuerySchema,
  OwnerRevenueQuery,
  ownerRevenueQuerySchema,
  PaymentWebhookPayload,
  paymentWebhookSchema,
  ProcessRefundRequest,
  processRefundSchema,
  PublicReviewsQuery,
  publicReviewsQuerySchema,
  QrPassActionRequest,
  qrPassActionSchema,
  ReconcileOfflinePaymentRequest,
  RequestOwnerPayoutRequest,
  requestOwnerPayoutSchema,
  UpsertUserPayoutProfileRequest,
  upsertUserPayoutProfileSchema,
  SettleCommissionReceivableRequest,
  settleCommissionReceivableSchema,
  reconcileOfflinePaymentSchema,
  RequestPhoneOtpRequest,
  requestPhoneOtpSchema,
  UpdateAvailabilitySlotRequest,
  updateAvailabilitySlotSchema,
  UpdateCommercialConfigRequest,
  UpdatePlatformFeatureConfigRequest,
  updatePlatformFeatureConfigSchema,
  updateCommercialConfigSchema,
  UpdateCustomerProfileRequest,
  updateCustomerProfileSchema,
  UpdateExperienceRequest,
  updateExperienceSchema,
  UpdatePayoutStatusRequest,
  updatePayoutStatusSchema,
  UpdateSlotStatusRequest,
  updateSlotStatusSchema,
  UpsertPartnerCommercialOverrideRequest,
  upsertPartnerCommercialOverrideSchema,
  VerifyPhoneOtpRequest,
  verifyPhoneOtpSchema,
  VerifyRazorpayPaymentRequest,
  verifyRazorpayPaymentSchema,
} from '@ttps/shared';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CurrentUser,
  Public,
  RequireMfa,
  RequirePermissions,
  RequireRoles,
} from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { BookingsService } from './bookings.service';
import { ExperienceSlotsService } from './experience-slots.service';
import { FinanceService } from './finance.service';

function extractMeta(req: Request) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

@ApiTags('phase2-public')
@Controller('public')
export class PublicMarketplaceController {
  constructor(
    @Inject(ExperienceSlotsService) private readonly slotsService: ExperienceSlotsService,
    @Inject(BookingsService) private readonly bookingsService: BookingsService,
    @Inject(FinanceService) private readonly financeService: FinanceService
  ) {}

  @Public()
  @Get('farms/:slug/availability')
  @ApiOperation({ summary: 'Get active experiences and open booking slots for a live farm' })
  getPublicAvailability(@Param('slug') slug: string) {
    return this.slotsService.listPublicFarmAvailability(slug);
  }

  @Public()
  @Get('farms/:slug/reviews')
  @ApiOperation({ summary: 'Get published verified-booking reviews for a live farm' })
  getPublicReviews(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(publicReviewsQuerySchema)) query: PublicReviewsQuery
  ) {
    return this.bookingsService.listPublicFarmReviews(slug, query);
  }

  @Public()
  @Post('webhooks/payments/:provider')
  @HttpCode(200)
  @ApiOperation({ summary: 'Idempotent signed payment gateway webhook receiver' })
  handleWebhook(
    @Param('provider') provider: string,
    @Headers('x-razorpay-signature') razorpaySig: string | undefined,
    @Headers('x-razorpay-event-id') razorpayEventId: string | undefined,
    @Headers('x-sandbox-signature') sandboxSig: string | undefined,
    @Req() req: Request & { rawBody?: Buffer },
    @Body(new ZodValidationPipe(paymentWebhookSchema)) body: PaymentWebhookPayload
  ) {
    const signature = razorpaySig ?? sandboxSig ?? '';
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body ?? {});
    return this.bookingsService.handlePaymentWebhook(
      provider,
      signature,
      rawBody,
      body,
      razorpayEventId
    );
  }
}

@ApiTags('phase2-owner')
@ApiBearerAuth()
@RequireRoles('FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER')
@Controller('owner')
export class OwnerMarketplaceController {
  constructor(
    @Inject(ExperienceSlotsService) private readonly slotsService: ExperienceSlotsService,
    @Inject(BookingsService) private readonly bookingsService: BookingsService,
    @Inject(FinanceService) private readonly financeService: FinanceService
  ) {}

  @Get('farms/:farmId/experiences')
  listExperiences(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string
  ) {
    return this.slotsService.listOwnExperiences(user.userId, farmId);
  }

  @Post('farms/:farmId/experiences')
  createExperience(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(createExperienceSchema)) dto: CreateExperienceRequest,
    @Req() req: Request
  ) {
    return this.slotsService.createExperience(user.userId, farmId, dto, extractMeta(req));
  }

  @Patch('experiences/:id')
  updateExperience(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) experienceId: string,
    @Body(new ZodValidationPipe(updateExperienceSchema)) dto: UpdateExperienceRequest,
    @Req() req: Request
  ) {
    return this.slotsService.updateExperience(user.userId, experienceId, dto, extractMeta(req));
  }

  @Get('farms/:farmId/slots')
  listSlots(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string
  ) {
    return this.slotsService.listOwnSlots(user.userId, farmId);
  }

  @Post('farms/:farmId/slots')
  createSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(createAvailabilitySlotSchema)) dto: CreateAvailabilitySlotRequest,
    @Req() req: Request
  ) {
    return this.slotsService.createSlot(user.userId, farmId, dto, extractMeta(req));
  }

  @Post('farms/:farmId/slots/bulk')
  createBulkSlots(@CurrentUser() user: AuthenticatedUser, @Param('farmId', ParseUUIDPipe) farmId: string, @Body(new ZodValidationPipe(createBulkAvailabilitySlotsSchema)) dto: CreateBulkAvailabilitySlotsRequest, @Req() req: Request) {
    return this.slotsService.createBulkSlots(user.userId, farmId, dto, extractMeta(req));
  }

  @Patch('slots/:id/status')
  updateSlotStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) slotId: string,
    @Body(new ZodValidationPipe(updateSlotStatusSchema)) dto: UpdateSlotStatusRequest,
    @Req() req: Request
  ) {
    return this.slotsService.updateSlotStatus(user.userId, slotId, dto, extractMeta(req));
  }

  @Patch('slots/:id')
  updateSlot(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) slotId: string,
    @Body(new ZodValidationPipe(updateAvailabilitySlotSchema)) dto: UpdateAvailabilitySlotRequest,
    @Req() req: Request
  ) {
    return this.slotsService.updateSlot(user.userId, slotId, dto, extractMeta(req));
  }

  @Get('bookings/summary')
  getOwnerBookingsSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.bookingsService.getOwnerBookingsSummary(user.userId);
  }

  @Get('bookings')
  listAllOwnerBookings(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(ownerBookingsQuerySchema)) query: OwnerBookingsQuery
  ) {
    return this.bookingsService.listOwnerAllBookings(user.userId, query);
  }

  @Get('farms/:farmId/bookings')
  listFarmBookings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Query(new ZodValidationPipe(ownerBookingsQuerySchema)) query: OwnerBookingsQuery
  ) {
    return this.bookingsService.listOwnerFarmBookings(user.userId, farmId, query);
  }

  @Get('payout-profile')
  getOwnerPayoutProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.financeService.getOwnerPayoutProfile(user);
  }

  @Put('payout-profile')
  upsertOwnerPayoutProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertUserPayoutProfileSchema)) dto: UpsertUserPayoutProfileRequest,
    @Req() req: Request
  ) {
    return this.financeService.upsertOwnerPayoutProfile(user, dto, extractMeta(req));
  }

  @Get('finance/revenue')
  getOwnerRevenueDashboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(ownerRevenueQuerySchema)) query: OwnerRevenueQuery
  ) {
    return this.financeService.getOwnerRevenueDashboard(user, query);
  }

  @Post('payouts/request')
  @HttpCode(201)
  requestOwnerPayout(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(requestOwnerPayoutSchema)) dto: RequestOwnerPayoutRequest,
    @Req() req: Request
  ) {
    return this.financeService.requestOwnerPayout(user, dto, extractMeta(req));
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  ownerCancelBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(cancelBookingSchema)) dto: CancelBookingRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.cancelBooking(user, bookingId, dto, true, extractMeta(req));
  }
}

@ApiTags('phase2-customer')
@ApiBearerAuth()
@RequireRoles('CUSTOMER')
@Controller('customer/bookings')
export class CustomerMarketplaceController {
  constructor(@Inject(BookingsService) private readonly bookingsService: BookingsService) {}

  @Get()
  listMyBookings(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(customerBookingsQuerySchema)) query: CustomerBookingsQuery
  ) {
    return this.bookingsService.listCustomerBookings(user.userId, query);
  }

  @Get(':id')
  getMyBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string
  ) {
    return this.bookingsService.getCustomerBooking(user.userId, bookingId);
  }

  @Post()
  createBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBookingSchema)) dto: CreateBookingRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.createBooking(user.userId, dto, extractMeta(req));
  }

  @Post(':id/pay-sandbox')
  @HttpCode(200)
  confirmSandboxPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(confirmSandboxPaymentSchema)) dto: ConfirmSandboxPaymentRequest
  ) {
    return this.bookingsService.confirmSandboxPayment(user.userId, bookingId, dto);
  }

  @Post(':id/razorpay/checkout')
  @HttpCode(200)
  getRazorpayCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string
  ) {
    return this.bookingsService.getRazorpayCheckoutSession(user.userId, bookingId);
  }

  @Post(':id/razorpay/verify')
  @HttpCode(200)
  verifyRazorpayPayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(verifyRazorpayPaymentSchema)) dto: VerifyRazorpayPaymentRequest
  ) {
    return this.bookingsService.verifyRazorpayPayment(user.userId, bookingId, dto);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancelBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(cancelBookingSchema)) dto: CancelBookingRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.cancelBooking(user, bookingId, dto, false, extractMeta(req));
  }

  @Post(':id/review')
  createReview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(createBookingReviewSchema)) dto: CreateBookingReviewRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.createBookingReview(user.userId, bookingId, dto, extractMeta(req));
  }
}

@ApiTags('phase2-customer-profile')
@ApiBearerAuth()
@RequireRoles('CUSTOMER')
@Controller('customer/profile')
export class CustomerProfileController {
  constructor(@Inject(BookingsService) private readonly bookingsService: BookingsService) {}

  @Get()
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.bookingsService.getCustomerProfile(user.userId);
  }

  @Patch()
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCustomerProfileSchema)) dto: UpdateCustomerProfileRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.updateCustomerProfile(user.userId, dto, extractMeta(req));
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('phone/request-otp')
  @HttpCode(200)
  requestPhoneOtp(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(requestPhoneOtpSchema)) dto: RequestPhoneOtpRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.requestPhoneChangeOtp(user.userId, dto, extractMeta(req));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('phone/verify')
  @HttpCode(200)
  verifyPhoneOtp(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyPhoneOtpSchema)) dto: VerifyPhoneOtpRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.verifyPhoneChangeOtp(user.userId, dto, extractMeta(req));
  }
}

@ApiTags('phase2-qr')
@ApiBearerAuth()
@RequireRoles('FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER', 'STAFF', 'ADMIN')
@Controller('ops/qr')
export class QrOperationsController {
  constructor(@Inject(BookingsService) private readonly bookingsService: BookingsService) {}

  @Get('bookings/summary')
  getOwnerBookingsSummary(@CurrentUser() user: AuthenticatedUser) {
    return this.bookingsService.getOwnerBookingsSummary(user.userId);
  }

  @Get('bookings')
  listGateEligibleBookings(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(opsQrBookingsQuerySchema)) query: OpsQrBookingsQuery
  ) {
    return this.bookingsService.listGateEligibleBookings(actor, query);
  }

  @Get('bookings/:bookingId')
  getGateBookingDetails(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('bookingId', ParseUUIDPipe) bookingId: string
  ) {
    return this.bookingsService.getGateBookingDetails(actor, bookingId);
  }

  @Post('bookings/:bookingId/verify')
  @HttpCode(200)
  verifyBookingGate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('bookingId', ParseUUIDPipe) bookingId: string
  ) {
    return this.bookingsService.verifyBookingGate(actor, bookingId);
  }

  @Post('bookings/:bookingId/check-in')
  @HttpCode(200)
  checkInBookingGate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() req: Request
  ) {
    return this.bookingsService.checkInBookingGate(actor, bookingId, extractMeta(req));
  }

  @Post('bookings/:bookingId/check-out')
  @HttpCode(200)
  checkOutBookingGate(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Req() req: Request
  ) {
    return this.bookingsService.checkOutBookingGate(actor, bookingId, extractMeta(req));
  }

  @Post('collect-arrival/:bookingId')
  @HttpCode(200)
  collectArrivalPayment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('bookingId', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(collectArrivalPaymentSchema)) dto: CollectArrivalPaymentRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.collectArrivalPayment(actor, bookingId, dto, extractMeta(req));
  }

  @Post('verify')
  @HttpCode(200)
  verifyQrPass(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(qrPassActionSchema)) dto: QrPassActionRequest
  ) {
    return this.bookingsService.verifyQrPass(actor, dto);
  }

  @Post('check-in')
  @HttpCode(200)
  checkIn(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(qrPassActionSchema)) dto: QrPassActionRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.checkInQrPass(actor, dto, extractMeta(req));
  }

  @Post('check-out')
  @HttpCode(200)
  checkOut(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(qrPassActionSchema)) dto: QrPassActionRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.checkOutQrPass(actor, dto, extractMeta(req));
  }
}

@ApiTags('phase2-finance')
@ApiBearerAuth()
@RequireRoles('ADMIN')
@RequireMfa()
@Controller('admin/finance')
export class FinanceController {
  constructor(@Inject(FinanceService) private readonly financeService: FinanceService) {}


  @RequirePermissions('finance.read')
  @Get('commercial-config')
  getCommercialConfig() {
    return this.financeService.getCommercialConfig();
  }

  @RequirePermissions('commercial.manage')
  @Put('commercial-config')
  updateCommercialConfig(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCommercialConfigSchema)) dto: UpdateCommercialConfigRequest,
    @Req() req: Request
  ) {
    return this.financeService.updateCommercialConfig(actor, dto, extractMeta(req));
  }

  @RequirePermissions('commercial.manage')
  @Put('partners/:userId/commercial-override')
  upsertPartnerOverride(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) partnerUserId: string,
    @Body(new ZodValidationPipe(upsertPartnerCommercialOverrideSchema))
    dto: UpsertPartnerCommercialOverrideRequest,
    @Req() req: Request
  ) {
    return this.financeService.upsertPartnerOverride(actor, partnerUserId, dto, extractMeta(req));
  }

  @RequirePermissions('commercial.manage')
  @Delete('partners/:userId/commercial-override')
  deletePartnerOverride(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) partnerUserId: string,
    @Body(new ZodValidationPipe(deletePartnerCommercialOverrideSchema))
    dto: DeletePartnerCommercialOverrideRequest,
    @Req() req: Request
  ) {
    return this.financeService.deletePartnerOverride(
      actor,
      partnerUserId,
      dto.reason,
      extractMeta(req)
    );
  }

  @RequirePermissions('finance.read')
  @Get('commercial-targets')
  listCommercialTargets(
    @Query(new ZodValidationPipe(adminFinanceSearchPageQuerySchema)) query: AdminFinanceSearchPageQuery
  ) {
    return this.financeService.listCommercialTargets(query);
  }

  @RequirePermissions('finance.read')
  @Get('commercial-overrides')
  listCommercialOverrides(
    @Query(new ZodValidationPipe(adminFinanceSearchPageQuerySchema)) query: AdminFinanceSearchPageQuery
  ) {
    return this.financeService.listCommercialOverrides(query);
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('role.manage')
  @Get('admins')
  listFinanceAdmins() {
    return this.financeService.listFinanceAdmins();
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('role.manage')
  @Post('admins/:userId/permissions')
  @HttpCode(200)
  delegateFinancePermission(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) targetUserId: string,
    @Body(new ZodValidationPipe(delegateAdminPermissionSchema)) dto: DelegateAdminPermissionRequest,
    @Req() req: Request
  ) {
    return this.financeService.delegateAdminFinancePermission(
      actor,
      targetUserId,
      dto,
      extractMeta(req)
    );
  }

  @RequirePermissions('finance.read')
  @Get('summary')
  getFinanceSummary() {
    return this.financeService.getFinanceSummary();
  }

  @RequirePermissions('finance.read')
  @Get('payments')
  listPayments(
    @Query(new ZodValidationPipe(adminFinancePaymentsQuerySchema)) query: AdminFinancePaymentsQuery
  ) {
    return this.financeService.listPaymentsPaginated(query);
  }

  @RequirePermissions('finance.read')
  @Get('refunds')
  listRefunds(
    @Query(new ZodValidationPipe(adminFinanceRefundsQuerySchema)) query: AdminFinanceRefundsQuery
  ) {
    return this.financeService.listRefundsPaginated(query);
  }

  @RequirePermissions('finance.read')
  @Get('payouts')
  listPayouts(
    @Query(new ZodValidationPipe(adminFinancePayoutsQuerySchema)) query: AdminFinancePayoutsQuery
  ) {
    return this.financeService.listPayoutsPaginated(query);
  }

  @RequirePermissions('finance.read')
  @Get('payout-ready-partners')
  listPayoutReadyPartners(
    @Query(new ZodValidationPipe(adminFinanceSearchPageQuerySchema)) query: AdminFinanceSearchPageQuery
  ) {
    return this.financeService.listPayoutReadyPartners(query);
  }

  @RequirePermissions('finance.read')
  @Get('ledger')
  getLedger() {
    return this.financeService.getLedgerOverview();
  }

  @RequirePermissions('finance.read')
  @Get('commission-receivables')
  listCommissionReceivables(
    @Query(new ZodValidationPipe(adminFinanceReceivablesQuerySchema))
    query: AdminFinanceReceivablesQuery
  ) {
    return this.financeService.listCommissionReceivables(query);
  }

  @RequirePermissions('finance.payout')
  @Post('commission-receivables/:id/settle')
  @HttpCode(200)
  settleCommissionReceivable(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(settleCommissionReceivableSchema)) dto: SettleCommissionReceivableRequest, @Req() req: Request) { return this.financeService.settleCommissionReceivable(actor, id, dto, extractMeta(req)); }

  @RequirePermissions('finance.payout')
  @Post('payments/:id/reconcile-offline')
  @HttpCode(200)
  reconcileOfflinePayment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) paymentId: string,
    @Body(new ZodValidationPipe(reconcileOfflinePaymentSchema)) dto: ReconcileOfflinePaymentRequest,
    @Req() req: Request
  ) {
    return this.financeService.reconcileOfflinePayment(actor, paymentId, dto, extractMeta(req));
  }

  @RequirePermissions('finance.refund')
  @Post('bookings/:id/refunds')
  createManualRefund(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(createManualRefundSchema)) dto: CreateManualRefundRequest,
    @Req() req: Request
  ) {
    return this.financeService.createManualRefund(actor, bookingId, dto, extractMeta(req));
  }

  @RequirePermissions('finance.refund')
  @Post('refunds/:id/process')
  @HttpCode(200)
  processRefund(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) refundId: string,
    @Body(new ZodValidationPipe(processRefundSchema)) dto: ProcessRefundRequest,
    @Req() req: Request
  ) {
    return this.financeService.processRefund(actor, refundId, dto, extractMeta(req));
  }

  @RequirePermissions('finance.refund')
  @Post('refunds/:id/sync')
  @HttpCode(200)
  syncRefundStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) refundId: string,
    @Req() req: Request
  ) {
    return this.financeService.syncRefundStatus(actor, refundId, extractMeta(req));
  }

  @RequirePermissions('finance.payout')
  @Post('payouts')
  createPayout(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPayoutSchema)) dto: CreatePayoutRequest,
    @Req() req: Request
  ) {
    return this.financeService.createPayout(actor, dto, extractMeta(req));
  }

  @RequirePermissions('finance.payout')
  @Patch('payouts/:id/status')
  updatePayoutStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) payoutId: string,
    @Body(new ZodValidationPipe(updatePayoutStatusSchema)) dto: UpdatePayoutStatusRequest,
    @Req() req: Request
  ) {
    return this.financeService.updatePayoutStatus(actor, payoutId, dto, extractMeta(req));
  }

  @RequirePermissions('finance.read')
  @Get('partners/:userId/details')
  getPartnerFinanceDetails(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Query(new ZodValidationPipe(adminPartnerFinanceDetailQuerySchema)) query: AdminPartnerFinanceDetailQuery
  ) {
    return this.financeService.getAdminPartnerFinanceDetails(userId, query, actor);
  }

  @RequirePermissions('finance.read')
  @Get('platform-revenue')
  getPlatformRevenue(
    @Query(new ZodValidationPipe(adminPlatformRevenueQuerySchema)) query: AdminPlatformRevenueQuery
  ) {
    return this.financeService.getAdminPlatformRevenue(query);
  }

  @RequirePermissions('finance.read')
  @Get('platform-revenue/export.csv')
  async exportPlatformRevenueCsv(
    @Query(new ZodValidationPipe(adminPlatformRevenueQuerySchema)) query: AdminPlatformRevenueQuery,
    @Res() res: Response
  ) {
    const csv = await this.financeService.exportAdminPlatformRevenueCsv(query);
    res
      .status(200)
      .type('text/csv; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="ttps-platform-revenue.csv"')
      .setHeader('Cache-Control', 'no-store')
      .send(csv);
  }
}

@ApiTags('admin-settings')
@ApiBearerAuth()
@RequireRoles('ADMIN')
@RequireMfa()
@Controller('admin/settings')
export class AdminFeatureSettingsController {
  constructor(@Inject(FinanceService) private readonly financeService: FinanceService) {}

  @RequirePermissions('finance.read')
  @Get('features')
  getFeatureSettings() { return this.financeService.getFeatureSettings(); }

  @RequirePermissions('commercial.manage')
  @Patch('features')
  updateFeatureSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(updatePlatformFeatureConfigSchema)) dto: UpdatePlatformFeatureConfigRequest,
    @Req() req: Request
  ) { return this.financeService.updateFeatureSettings(actor, dto, extractMeta(req)); }
}

@ApiTags('phase2-admin-bookings')
@ApiBearerAuth()
@RequireRoles('ADMIN')
@RequireMfa()
@Controller()
export class AdminBookingsController {
  constructor(@Inject(BookingsService) private readonly bookingsService: BookingsService) {}

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Get('ops/bookings')
  listOpsBookings(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(adminBookingsQuerySchema)) query: AdminBookingsQuery
  ) {
    return this.bookingsService.listAdminBookings(query, actor);
  }

  @RequirePermissions('audit.read')
  @Get('admin/bookings')
  listBookings(@Query(new ZodValidationPipe(adminBookingsQuerySchema)) query: AdminBookingsQuery) {
    return this.bookingsService.listAdminBookings(query);
  }

  @RequirePermissions('farm.suspend')
  @Post('admin/bookings/:id/cancel')
  @HttpCode(200)
  adminCancelBooking(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) bookingId: string,
    @Body(new ZodValidationPipe(cancelBookingSchema)) dto: CancelBookingRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.cancelBooking(actor, bookingId, dto, 'ADMIN', extractMeta(req));
  }

  @RequirePermissions('media.moderate')
  @Get('admin/reviews')
  listReviews(@Query(new ZodValidationPipe(adminReviewsQuerySchema)) query: AdminReviewsQuery) {
    return this.bookingsService.listAdminReviews(query);
  }

  @RequirePermissions('media.moderate')
  @Patch('admin/reviews/:id/moderate')
  moderateReview(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) reviewId: string,
    @Body(new ZodValidationPipe(moderateBookingReviewSchema)) dto: ModerateBookingReviewRequest,
    @Req() req: Request
  ) {
    return this.bookingsService.moderateBookingReview(actor, reviewId, dto, extractMeta(req));
  }
}
