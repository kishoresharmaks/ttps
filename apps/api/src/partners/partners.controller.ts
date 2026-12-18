import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateFarmDraftRequest,
  createFarmDraftSchema,
  MAX_FARM_PHOTO_BYTES,
  OwnerBookingsQuery,
  ownerBookingsQuerySchema,
  ReplaceFarmActivitiesRequest,
  replaceFarmActivitiesSchema,
  ReplaceFarmFacilitiesRequest,
  replaceFarmFacilitiesSchema,
  ReplaceFarmFoodItemsRequest,
  replaceFarmFoodItemsSchema,
  UpdateFarmDetailsRequest,
  updateFarmDetailsSchema,
  UpsertPartnerProfileRequest,
  upsertPartnerProfileSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { BookingsService } from '../marketplace/bookings.service';
import { PartnersService } from './partners.service';

function extractMeta(req: Request) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

@ApiTags('franchise-partner')
@ApiBearerAuth()
@RequireRoles('FRANCHISE_PARTNER')
@Controller('franchise')
export class FranchisePartnerController {
  constructor(
    @Inject(PartnersService) private readonly partnersService: PartnersService,
    @Inject(BookingsService) private readonly bookingsService: BookingsService
  ) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get Franchise Partner business profile' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getProfile(user.userId, 'FRANCHISE');
  }

  @Put('profile')
  @ApiOperation({ summary: 'Create or update Franchise Partner profile' })
  upsertProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertPartnerProfileSchema)) dto: UpsertPartnerProfileRequest,
    @Req() req: Request
  ) {
    return this.partnersService.upsertProfile(user.userId, 'FRANCHISE', dto, extractMeta(req));
  }

  @Get('farms')
  @ApiOperation({ summary: 'List Franchise Partner farms' })
  listFarms(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.listFarms(user.userId, 'FRANCHISE');
  }

  @Post('farms')
  @ApiOperation({ summary: 'Create a Franchise Partner farm draft' })
  createFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createFarmDraftSchema)) dto: CreateFarmDraftRequest,
    @Req() req: Request
  ) {
    return this.partnersService.createFarmDraft(user.userId, 'FRANCHISE', dto, extractMeta(req));
  }

  @Get('farms/:id')
  @ApiOperation({ summary: 'Get Franchise Partner farm detail' })
  getFarm(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.partnersService.getFarmDetail(user.userId, 'FRANCHISE', id);
  }

  @Patch('farms/:id')
  @ApiOperation({ summary: 'Update Franchise Partner farm draft or submit published revision' })
  updateFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateFarmDetailsSchema)) dto: UpdateFarmDetailsRequest,
    @Req() req: Request
  ) {
    return this.partnersService.updateFarmDetails(user.userId, 'FRANCHISE', id, dto, extractMeta(req));
  }

  @Post('farms/:id/media')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload photo for Franchise Partner farm' })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024, files: 1 } })
  )
  uploadPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Req() req: Request
  ) {
    if (!file?.buffer) {
      throw new BadRequestException({ code: 'PHOTO_FILE_REQUIRED', message: 'Attach an image file' });
    }
    return this.partnersService.uploadFarmPhoto(
      user.userId,
      'FRANCHISE',
      id,
      file.buffer,
      extractMeta(req)
    );
  }

  @Post('farms/:id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Submit Franchise Partner farm for verification' })
  submitFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.submitFarm(user.userId, 'FRANCHISE', id, extractMeta(req));
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Discovery & contact-intent counts for Franchise Partner farms' })
  getAnalytics(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerAnalytics(user.userId, 'FRANCHISE');
  }

  @Get('earnings')
  @ApiOperation({ summary: 'Settled payouts and net booking credits for Franchise Partner' })
  getEarnings(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerEarnings(user.userId, 'FRANCHISE');
  }

  @Get('bookings')
  @ApiOperation({ summary: 'List cursor-paginated bookings across Franchise Partner farms' })
  listBookings(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(ownerBookingsQuerySchema)) query: OwnerBookingsQuery
  ) {
    return this.bookingsService.listOwnerAllBookings(user.userId, query, 'FRANCHISE');
  }

  @Put('farms/:id/activities')
  @ApiOperation({ summary: 'Replace activities list for an editable Franchise Partner farm' })
  replaceActivities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replaceFarmActivitiesSchema)) dto: ReplaceFarmActivitiesRequest,
    @Req() req: Request
  ) {
    return this.partnersService.replaceActivities(
      user.userId,
      'FRANCHISE',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Put('farms/:id/facilities')
  @ApiOperation({ summary: 'Replace facilities list for an editable Franchise Partner farm' })
  replaceFacilities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replaceFarmFacilitiesSchema)) dto: ReplaceFarmFacilitiesRequest,
    @Req() req: Request
  ) {
    return this.partnersService.replaceFacilities(
      user.userId,
      'FRANCHISE',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Put('farms/:id/food-items')
  @ApiOperation({ summary: 'Replace food menu items for an editable Franchise Partner farm' })
  replaceFoodItems(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replaceFarmFoodItemsSchema)) dto: ReplaceFarmFoodItemsRequest,
    @Req() req: Request
  ) {
    return this.partnersService.replaceFoodItems(
      user.userId,
      'FRANCHISE',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Post('farms/:id/pause')
  @HttpCode(200)
  @ApiOperation({ summary: 'Temporarily pause a published Franchise Partner farm' })
  pauseFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.pauseFarm(user.userId, 'FRANCHISE', id, extractMeta(req));
  }

  @Post('farms/:id/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resume a partner-paused Franchise Partner farm' })
  resumeFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.resumeFarm(user.userId, 'FRANCHISE', id, extractMeta(req));
  }

  @Post('farms/:id/clone-draft')
  @ApiOperation({ summary: 'Clone a rejected Franchise Partner farm into a new draft' })
  cloneRejected(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.cloneRejectedToDraft(
      user.userId,
      'FRANCHISE',
      id,
      extractMeta(req)
    );
  }
}

@ApiTags('independent-partner')
@ApiBearerAuth()
@RequireRoles('INDEPENDENT_PARTNER')
@Controller('partner')
export class IndependentPartnerController {
  constructor(
    @Inject(PartnersService) private readonly partnersService: PartnersService,
    @Inject(BookingsService) private readonly bookingsService: BookingsService
  ) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get Independent Partner business profile & preserved brand identity' })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getProfile(user.userId, 'INDEPENDENT');
  }

  @Put('profile')
  @ApiOperation({ summary: 'Create or update Independent Partner profile & brand name' })
  upsertProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertPartnerProfileSchema)) dto: UpsertPartnerProfileRequest,
    @Req() req: Request
  ) {
    return this.partnersService.upsertProfile(user.userId, 'INDEPENDENT', dto, extractMeta(req));
  }

  @Get('farms')
  @ApiOperation({ summary: 'List Independent Partner farms' })
  listFarms(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.listFarms(user.userId, 'INDEPENDENT');
  }

  @Post('farms')
  @ApiOperation({ summary: 'Create an Independent Partner farm draft retaining partner brand name' })
  createFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createFarmDraftSchema)) dto: CreateFarmDraftRequest,
    @Req() req: Request
  ) {
    return this.partnersService.createFarmDraft(user.userId, 'INDEPENDENT', dto, extractMeta(req));
  }

  @Get('farms/:id')
  @ApiOperation({ summary: 'Get Independent Partner farm detail' })
  getFarm(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.partnersService.getFarmDetail(user.userId, 'INDEPENDENT', id);
  }

  @Patch('farms/:id')
  @ApiOperation({ summary: 'Update Independent Partner farm draft or submit published revision' })
  updateFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateFarmDetailsSchema)) dto: UpdateFarmDetailsRequest,
    @Req() req: Request
  ) {
    return this.partnersService.updateFarmDetails(
      user.userId,
      'INDEPENDENT',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Post('farms/:id/media')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload photo for Independent Partner farm' })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024, files: 1 } })
  )
  uploadPhoto(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Req() req: Request
  ) {
    if (!file?.buffer) {
      throw new BadRequestException({ code: 'PHOTO_FILE_REQUIRED', message: 'Attach an image file' });
    }
    return this.partnersService.uploadFarmPhoto(
      user.userId,
      'INDEPENDENT',
      id,
      file.buffer,
      extractMeta(req)
    );
  }

  @Post('farms/:id/submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Submit Independent Partner farm for verification' })
  submitFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.submitFarm(user.userId, 'INDEPENDENT', id, extractMeta(req));
  }

  @Get('analytics')
  @ApiOperation({ summary: 'Discovery & contact-intent counts for Independent Partner farms' })
  getAnalytics(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerAnalytics(user.userId, 'INDEPENDENT');
  }

  @Get('earnings')
  @ApiOperation({ summary: 'Settled payouts and net booking credits for Independent Partner' })
  getEarnings(@CurrentUser() user: AuthenticatedUser) {
    return this.partnersService.getPartnerEarnings(user.userId, 'INDEPENDENT');
  }

  @Get('bookings')
  @ApiOperation({ summary: 'List cursor-paginated bookings across Independent Partner farms' })
  listBookings(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(ownerBookingsQuerySchema)) query: OwnerBookingsQuery
  ) {
    return this.bookingsService.listOwnerAllBookings(user.userId, query, 'INDEPENDENT');
  }

  @Put('farms/:id/activities')
  @ApiOperation({ summary: 'Replace activities list for an editable Independent Partner farm' })
  replaceActivities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replaceFarmActivitiesSchema)) dto: ReplaceFarmActivitiesRequest,
    @Req() req: Request
  ) {
    return this.partnersService.replaceActivities(
      user.userId,
      'INDEPENDENT',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Put('farms/:id/facilities')
  @ApiOperation({ summary: 'Replace facilities list for an editable Independent Partner farm' })
  replaceFacilities(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replaceFarmFacilitiesSchema)) dto: ReplaceFarmFacilitiesRequest,
    @Req() req: Request
  ) {
    return this.partnersService.replaceFacilities(
      user.userId,
      'INDEPENDENT',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Put('farms/:id/food-items')
  @ApiOperation({ summary: 'Replace food menu items for an editable Independent Partner farm' })
  replaceFoodItems(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replaceFarmFoodItemsSchema)) dto: ReplaceFarmFoodItemsRequest,
    @Req() req: Request
  ) {
    return this.partnersService.replaceFoodItems(
      user.userId,
      'INDEPENDENT',
      id,
      dto,
      extractMeta(req)
    );
  }

  @Post('farms/:id/pause')
  @HttpCode(200)
  @ApiOperation({ summary: 'Temporarily pause a published Independent Partner farm' })
  pauseFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.pauseFarm(user.userId, 'INDEPENDENT', id, extractMeta(req));
  }

  @Post('farms/:id/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resume a partner-paused Independent Partner farm' })
  resumeFarm(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.resumeFarm(user.userId, 'INDEPENDENT', id, extractMeta(req));
  }

  @Post('farms/:id/clone-draft')
  @ApiOperation({ summary: 'Clone a rejected Independent Partner farm into a new draft' })
  cloneRejected(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request
  ) {
    return this.partnersService.cloneRejectedToDraft(
      user.userId,
      'INDEPENDENT',
      id,
      extractMeta(req)
    );
  }
}
