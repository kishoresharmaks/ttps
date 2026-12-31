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
  AdminVerificationDecisionRequest,
  adminVerificationDecisionSchema,
  AdminVerificationsQuery,
  adminVerificationsQuerySchema,
  AmendInspectionRequest,
  amendInspectionSchema,
  CreateDistrictDddpAssignmentRequest,
  createDistrictDddpAssignmentSchema,
  DddpVerificationQueueQuery,
  dddpVerificationQueueQuerySchema,
  FarmerResubmitCorrectionRequest,
  farmerResubmitCorrectionSchema,
  MAX_FARM_PHOTO_BYTES,
  SaveInspectionDraftRequest,
  saveInspectionDraftSchema,
  ScheduleInspectionRequest,
  scheduleInspectionSchema,
  SubmitDddpVerificationRequest,
  submitDddpVerificationSchema,
  UpdateDistrictDddpAssignmentRequest,
  updateDistrictDddpAssignmentSchema,
  verificationEvidenceMetaSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { Authenticated, CurrentUser, RequireMfa, RequireRoles } from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { FarmVerificationService } from './farm-verification.service';

function extractMeta(req: Request) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

@ApiTags('farm-verification')
@ApiBearerAuth()
@Controller()
export class FarmVerificationController {
  constructor(
    @Inject(FarmVerificationService)
    private readonly verificationService: FarmVerificationService
  ) {}

  // ---------------------------------------------------------------------------
  // Farmer Endpoints
  // ---------------------------------------------------------------------------

  @RequireRoles('FARMER')
  @Get('farmer/farms/:id/verification')
  @ApiOperation({ summary: 'Get verification status, timeline, DDDP remarks, and correction checklist' })
  getFarmerVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string
  ) {
    return this.verificationService.getFarmerVerificationDetail(user.userId, farmId);
  }

  @RequireRoles('FARMER')
  @Post('farmer/farms/:id/verification/resubmit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resubmit farm after addressing DDDP or Admin correction requests' })
  resubmitCorrections(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(farmerResubmitCorrectionSchema))
    dto: FarmerResubmitCorrectionRequest,
    @Req() req: Request
  ) {
    return this.verificationService.resubmitAfterCorrections(
      user.userId,
      farmId,
      dto,
      extractMeta(req)
    );
  }

  // ---------------------------------------------------------------------------
  // DDDP Endpoints (strictly district-scoped on server)
  // ---------------------------------------------------------------------------

  @RequireRoles('DDDP')
  @Get('dddp/verifications')
  @ApiOperation({ summary: 'List all farms in DDDP assigned district(s) for verification' })
  listDddpFarms(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(dddpVerificationQueueQuerySchema))
    query: DddpVerificationQueueQuery
  ) {
    return this.verificationService.listDddpDistrictFarms(user.userId, query);
  }

  @RequireRoles('DDDP')
  @Get('dddp/verifications/:farmId')
  @ApiOperation({ summary: 'Get full submitted farm details and verification history for DDDP inspection' })
  getDddpFarmDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string
  ) {
    return this.verificationService.getDddpFarmVerificationDetail(user.userId, farmId);
  }

  @RequireRoles('DDDP')
  @Post('dddp/verifications/:farmId/schedule')
  @HttpCode(200)
  @ApiOperation({ summary: 'Schedule physical inspection date for a farm' })
  scheduleInspection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(scheduleInspectionSchema)) dto: ScheduleInspectionRequest,
    @Req() req: Request
  ) {
    return this.verificationService.scheduleInspection(
      user.userId,
      farmId,
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('DDDP')
  @Post('dddp/verifications/:farmId/inspections/start')
  @HttpCode(200)
  @ApiOperation({ summary: 'Start or resume physical inspection with dynamic facility checklist' })
  startInspection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Req() req: Request
  ) {
    return this.verificationService.startOrGetInspection(user.userId, farmId, extractMeta(req));
  }

  @RequireRoles('DDDP')
  @Put('dddp/verifications/:farmId/inspections/:inspectionId')
  @ApiOperation({ summary: 'Save draft inspection notes, GPS coordinates, and checklist item results' })
  saveInspectionDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @Body(new ZodValidationPipe(saveInspectionDraftSchema)) dto: SaveInspectionDraftRequest
  ) {
    return this.verificationService.saveInspectionDraft(user.userId, farmId, inspectionId, dto);
  }

  @RequireRoles('DDDP')
  @Post('dddp/verifications/:farmId/inspections/:inspectionId/evidence')
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload inspection photograph/evidence with GPS and remarks' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FARM_PHOTO_BYTES + 1024 * 1024,
        files: 1,
      },
    })
  )
  uploadEvidence(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @UploadedFile() file: { buffer?: Buffer } | undefined,
    @Body() rawBody: Record<string, unknown>,
    @Req() req: Request
  ) {
    if (!file?.buffer) {
      throw new BadRequestException({
        code: 'EVIDENCE_FILE_REQUIRED',
        message: 'Attach an image file in the "file" field',
      });
    }
    const parsedMeta = verificationEvidenceMetaSchema.safeParse(rawBody);
    const metaData = parsedMeta.success ? parsedMeta.data : {};
    return this.verificationService.uploadInspectionEvidence(
      user.userId,
      farmId,
      inspectionId,
      file.buffer,
      metaData,
      extractMeta(req)
    );
  }

  @RequireRoles('DDDP')
  @Post('dddp/verifications/:farmId/inspections/:inspectionId/submit')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Submit final DDDP inspection report and recommendation (Approve to Admin, Reject, Request Corrections, or Reinspection)',
  })
  submitDddpVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @Body(new ZodValidationPipe(submitDddpVerificationSchema))
    dto: SubmitDddpVerificationRequest,
    @Req() req: Request
  ) {
    return this.verificationService.submitDddpVerification(
      user.userId,
      farmId,
      inspectionId,
      dto,
      extractMeta(req)
    );
  }

  // ---------------------------------------------------------------------------
  // Admin Endpoints (final approval authority & district DDDP mappings)
  // ---------------------------------------------------------------------------

  @RequireMfa()
  @RequireRoles('ADMIN', 'STAFF')
  @Get('admin/verifications')
  @ApiOperation({ summary: 'List all farm verifications across districts with filters and status counts' })
  listAdminVerifications(
    @Query(new ZodValidationPipe(adminVerificationsQuerySchema))
    query: AdminVerificationsQuery
  ) {
    return this.verificationService.listAdminVerifications(query);
  }

  @RequireMfa()
  @RequireRoles('ADMIN', 'STAFF')
  @Get('admin/verifications/:farmId')
  @ApiOperation({ summary: 'Get complete farm submission, DDDP inspection report, evidence, and history' })
  getAdminVerificationDetail(@Param('farmId', ParseUUIDPipe) farmId: string) {
    return this.verificationService.getAdminVerificationDetail(farmId);
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/verifications/:farmId/decision')
  @HttpCode(200)
  @ApiOperation({ summary: 'Admin final decision: Approve, Approve & Publish, Publish, Reject, or Request Changes' })
  submitAdminDecision(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(adminVerificationDecisionSchema))
    dto: AdminVerificationDecisionRequest,
    @Req() req: Request
  ) {
    return this.verificationService.submitAdminDecision(actor, farmId, dto, extractMeta(req));
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/verifications/:farmId/inspections/:inspectionId/amend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Open an audited amendment for a locked inspection report' })
  amendInspection(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @Body(new ZodValidationPipe(amendInspectionSchema)) dto: AmendInspectionRequest,
    @Req() req: Request
  ) {
    return this.verificationService.amendInspection(
      actor,
      farmId,
      inspectionId,
      dto,
      extractMeta(req)
    );
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/verifications/:farmId/retry-allocation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Retry automatic district-based DDDP allocation for an unassigned farm' })
  retryAllocation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('farmId', ParseUUIDPipe) farmId: string,
    @Req() req: Request
  ) {
    return this.verificationService.retryDistrictAllocation(actor, farmId, extractMeta(req));
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Get('admin/district-dddp-mappings')
  @ApiOperation({ summary: 'List automatic State/District-to-DDDP allocation mappings' })
  listMappings() {
    return this.verificationService.listDistrictDddpMappings();
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Post('admin/district-dddp-mappings')
  @ApiOperation({ summary: 'Create automatic State/District-to-DDDP mapping and reconcile unassigned farms' })
  createMapping(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createDistrictDddpAssignmentSchema))
    dto: CreateDistrictDddpAssignmentRequest,
    @Req() req: Request
  ) {
    return this.verificationService.createDistrictDddpMapping(actor, dto, extractMeta(req));
  }

  @RequireMfa()
  @RequireRoles('ADMIN')
  @Patch('admin/district-dddp-mappings/:id')
  @ApiOperation({ summary: 'Update status or effective date of a district-to-DDDP mapping' })
  updateMapping(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) mappingId: string,
    @Body(new ZodValidationPipe(updateDistrictDddpAssignmentSchema))
    dto: UpdateDistrictDddpAssignmentRequest,
    @Req() req: Request
  ) {
    return this.verificationService.updateDistrictDddpMapping(
      actor,
      mappingId,
      dto,
      extractMeta(req)
    );
  }

  // ---------------------------------------------------------------------------
  // In-App Notifications
  // ---------------------------------------------------------------------------

  @Authenticated()
  @Get('notifications')
  @ApiOperation({ summary: 'List current user notifications and unread count' })
  listMyNotifications(@CurrentUser() user: AuthenticatedUser) {
    return this.verificationService.listMyNotifications(user.userId);
  }

  @Authenticated()
  @Post('notifications/:id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) notificationId: string
  ) {
    return this.verificationService.markNotificationRead(user.userId, notificationId);
  }

  @Authenticated()
  @Post('notifications/read-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark all current user notifications as read' })
  markAllRead(@CurrentUser() user: AuthenticatedUser) {
    return this.verificationService.markAllNotificationsRead(user.userId);
  }
}
