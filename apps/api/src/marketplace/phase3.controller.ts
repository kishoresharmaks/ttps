import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AddCustomerTripStopRequest, addCustomerTripStopSchema, CheckoutGroupProgramRequest, checkoutGroupProgramSchema, CreateCustomerTripRequest, createCustomerTripSchema, CreateGroupProgramRequest, createGroupProgramRequestSchema, DeclineGroupProgramRequest, declineGroupProgramRequestSchema, RespondGroupProgramRequest, respondGroupProgramRequestSchema, reorderCustomerTripStopsSchema } from '@ttps/shared';
import { z } from 'zod';
import type { Request } from 'express';
import { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequireRoles } from '../auth/decorators';
import { RequestMeta } from '../auth/auth.service';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { GroupCheckoutService } from './group-checkout.service';
import { Phase3Service } from './phase3.service';

function extractMeta(req: Request): RequestMeta { return { ipAddress: req.ip, userAgent: req.headers['user-agent'] }; }

@ApiTags('phase3-customer')
@ApiBearerAuth()
@RequireRoles('CUSTOMER')
@Controller('customer')
export class CustomerPhase3Controller {
  constructor(
    @Inject(Phase3Service) private readonly service: Phase3Service,
    @Inject(GroupCheckoutService) private readonly groupCheckoutService: GroupCheckoutService,
  ) {}

  @Post('group-program-requests')
  createGroupRequest(@CurrentUser() actor: AuthenticatedUser, @Body(new ZodValidationPipe(createGroupProgramRequestSchema)) dto: CreateGroupProgramRequest) { return this.service.createGroupRequest(actor.userId, dto); }
  @Get('group-program-requests')
  listGroupRequests(@CurrentUser() actor: AuthenticatedUser) { return this.service.listCustomerGroupRequests(actor.userId); }
  @Post('group-program-requests/:id/accept')
  acceptQuote(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) { return this.service.acceptGroupQuote(actor.userId, id); }
  @Post('group-program-requests/:id/decline')
  declineQuote(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(declineGroupProgramRequestSchema)) dto: DeclineGroupProgramRequest,
    @Req() req: Request,
  ) {
    return this.service.declineGroupQuote(actor.userId, id, dto, extractMeta(req));
  }
  @Post('group-program-requests/:id/checkout')
  checkoutGroupRequest(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(checkoutGroupProgramSchema)) dto: CheckoutGroupProgramRequest,
    @Req() req: Request,
  ) {
    return this.groupCheckoutService.checkoutGroupProgramRequest(actor.userId, id, dto, extractMeta(req));
  }
  @Post('group-program-requests/:id/bookings/:bookingId')
  linkGroupBooking(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Param('bookingId', ParseUUIDPipe) bookingId: string) { return this.service.linkGroupBooking(actor.userId, id, bookingId); }

  @Post('trips')
  createTrip(@CurrentUser() actor: AuthenticatedUser, @Body(new ZodValidationPipe(createCustomerTripSchema)) dto: CreateCustomerTripRequest) { return this.service.createTrip(actor.userId, dto); }
  @Get('trips')
  listTrips(@CurrentUser() actor: AuthenticatedUser) { return this.service.listTrips(actor.userId); }
  @Post('trips/:id/stops')
  addStop(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(addCustomerTripStopSchema)) dto: AddCustomerTripStopRequest) { return this.service.addTripStop(actor.userId, id, dto); }
  @Post('trips/:id/reorder')
  reorderStops(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(reorderCustomerTripStopsSchema)) dto: z.infer<typeof reorderCustomerTripStopsSchema>) { return this.service.reorderTripStops(actor.userId, id, dto.stopIds); }
  @Get('loyalty')
  loyalty(@CurrentUser() actor: AuthenticatedUser) { return this.service.loyaltyAccount(actor.userId); }
}

@ApiTags('phase3-host')
@ApiBearerAuth()
@RequireRoles('FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER')
@Controller('owner/farms')
export class OwnerGroupProgramsController {
  constructor(@Inject(Phase3Service) private readonly service: Phase3Service) {}
  @Get(':farmId/group-program-requests')
  list(@CurrentUser() actor: AuthenticatedUser, @Param('farmId', ParseUUIDPipe) farmId: string) { return this.service.listOwnerGroupRequests(actor, farmId); }
  @Post('group-program-requests/:id/respond')
  respond(@CurrentUser() actor: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(respondGroupProgramRequestSchema)) dto: RespondGroupProgramRequest, @Req() req: Request) { return this.service.respondGroupRequest(actor, id, dto, extractMeta(req)); }
}
