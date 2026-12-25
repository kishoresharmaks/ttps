import {
  Body,
  Controller,
  Delete,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AdminCataloguesQuery,
  adminCataloguesQuerySchema,
  AdminPartnersQuery,
  adminPartnersQuerySchema,
  AdminRevisionsQuery,
  adminRevisionsQuerySchema,
  AssignFarmDddpRequest,
  assignFarmDddpSchema,
  AuditLogQuery,
  auditLogQuerySchema,
  CreateDddpProfileRequest,
  createDddpProfileSchema,
  CreateGovernanceTicketRequest,
  createGovernanceTicketSchema,
  DelegateFarmApproveRequest,
  delegateFarmApproveSchema,
  DelegateStaffPermissionRequest,
  delegateStaffPermissionSchema,
  GovernanceTicketsQuery,
  governanceTicketsQuerySchema,
  ModerateFarmMediaRequest,
  moderateFarmMediaSchema,
  OpsDddpRequestsQuery,
  opsDddpRequestsQuerySchema,
  OpsDddpsQuery,
  opsDddpsQuerySchema,
  OpsFarmQueueQuery,
  opsFarmQueueQuerySchema,
  OpsOptionalReasonDecisionRequest,
  opsOptionalReasonDecisionSchema,
  OpsReasonDecisionRequest,
  opsReasonDecisionSchema,
  OpsStartReviewRequest,
  opsStartReviewSchema,
  RejectDddpRequest,
  rejectDddpRequestSchema,
  ReviewFarmRevisionRequest,
  reviewFarmRevisionSchema,
  UnassignFarmDddpRequest,
  unassignFarmDddpSchema,
  UpdateCatalogueItemRequest,
  updateCatalogueItemSchema,
  UpdateDddpDistrictRequest,
  updateDddpDistrictSchema,
  UpdateDddpStatusRequest,
  updateDddpStatusSchema,
  UpdateGovernanceTicketStatusRequest,
  updateGovernanceTicketStatusSchema,
  UpsertCatalogueItemRequest,
  upsertCatalogueItemSchema,
  UpsertFranchiseComplianceRequest,
  upsertFranchiseComplianceSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  Authenticated,
  CurrentUser,
  RequireMfa,
  RequirePermissions,
  RequireRoles,
} from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { AdminGovernanceService } from './admin-governance.service';
import { AdminOpsService } from './admin-ops.service';
import { DddpOpsService } from './dddp-ops.service';

function extractMeta(req: Request) {
  return { ipAddress: req.ip, userAgent: req.headers['user-agent'] };
}

@ApiTags('ops-admin')
@ApiBearerAuth()
@RequireMfa()
@Controller()
export class AdminOpsController {
  constructor(
    @Inject(AdminOpsService) private readonly adminOpsService: AdminOpsService,
    @Inject(DddpOpsService) private readonly dddpOpsService: DddpOpsService,
    @Inject(AdminGovernanceService) private readonly adminGovernanceService: AdminGovernanceService
  ) {}

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Get('ops/farms')
  @ApiOperation({ summary: 'List farm applications in review queue (district-scoped for Staff)' })
  listQueue(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(opsFarmQueueQuerySchema)) query: OpsFarmQueueQuery
  ) {
    return this.adminOpsService.listReviewQueue(actor, query);
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Get('ops/farms/:id')
  @ApiOperation({ summary: 'Get detailed farm application for Staff/Admin review' })
  getFarmDetail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string
  ) {
    return this.adminOpsService.getFarmForReview(actor, farmId);
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Post('ops/farms/:id/start-review')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move SUBMITTED farm to UNDER_REVIEW' })
  startReview(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsStartReviewSchema)) dto: OpsStartReviewRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'UNDER_REVIEW',
      'FARM_REVIEW_STARTED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.request_correction')
  @Post('ops/farms/:id/request-correction')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move UNDER_REVIEW farm to CORRECTION_REQUESTED with reason' })
  requestCorrection(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsReasonDecisionSchema)) dto: OpsReasonDecisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'CORRECTION_REQUESTED',
      'FARM_CORRECTION_REQUESTED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.approve')
  @Post('ops/farms/:id/approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve an UNDER_REVIEW farm (requires farm.approve permission)' })
  approveFarm(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsOptionalReasonDecisionSchema))
    dto: OpsOptionalReasonDecisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'APPROVED',
      'FARM_APPROVED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.approve')
  @Post('ops/farms/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a farm application with required reason' })
  rejectFarm(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsReasonDecisionSchema)) dto: OpsReasonDecisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'REJECTED',
      'FARM_REJECTED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('media.moderate')
  @Patch('ops/farms/:id/media/:mediaId/moderate')
  @ApiOperation({ summary: 'Approve or reject farm media photo' })
  moderateMedia(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body(new ZodValidationPipe(moderateFarmMediaSchema)) dto: ModerateFarmMediaRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.moderateMedia(actor, farmId, mediaId, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('farm.publish')
  @Post('admin/farms/:id/publish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish an APPROVED, PAUSED, or SUSPENDED farm (Admin only)' })
  publishFarm(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsOptionalReasonDecisionSchema))
    dto: OpsOptionalReasonDecisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'PUBLISHED',
      'FARM_PUBLISHED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('farm.suspend')
  @Post('admin/farms/:id/pause')
  @HttpCode(200)
  @ApiOperation({ summary: 'Pause a PUBLISHED farm as Admin (blocks farmer self-resume)' })
  pauseFarm(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsOptionalReasonDecisionSchema))
    dto: OpsOptionalReasonDecisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'PAUSED',
      'FARM_ADMIN_PAUSED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.suspend')
  @Post('admin/farms/:id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend an APPROVED, PUBLISHED, or PAUSED farm (Admin or delegated district Staff)' })
  suspendFarm(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(opsReasonDecisionSchema)) dto: OpsReasonDecisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.transitionFarm(
      actor,
      farmId,
      'SUSPENDED',
      'FARM_SUSPENDED',
      dto,
      extractMeta(req)
    );
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('farm.review')
  @Get('admin/revisions')
  @ApiOperation({ summary: 'List cursor-paginated farm edit requests across farms for Admin review' })
  listAdminRevisions(
    @Query(new ZodValidationPipe(adminRevisionsQuerySchema)) query: AdminRevisionsQuery
  ) {
    return this.adminOpsService.listAdminRevisions(query);
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('farm.approve')
  @Post('admin/farms/:id/revisions/:revisionId/review')
  @HttpCode(200)
  @ApiOperation({ summary: 'Approve or reject a pending published-farm revision' })
  reviewRevision(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Param('revisionId', ParseUUIDPipe) revisionId: string,
    @Body(new ZodValidationPipe(reviewFarmRevisionSchema)) dto: ReviewFarmRevisionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.reviewRevision(actor, farmId, revisionId, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('role.manage')
  @Post('admin/staff/:id/farm-approve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Grant or revoke delegated farm.approve permission on a STAFF user' })
  delegateFarmApprove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) staffUserId: string,
    @Body(new ZodValidationPipe(delegateFarmApproveSchema)) dto: DelegateFarmApproveRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.delegateFarmApproveToStaff(
      actor,
      staffUserId,
      dto.enabled,
      extractMeta(req)
    );
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('role.manage')
  @Post('admin/staff/:id/permissions')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Grant or revoke delegated operational permissions (farm.approve, farm.suspend, dddp.assign, dddp.reassign) on a STAFF user',
  })
  delegateStaffPermission(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) staffUserId: string,
    @Body(new ZodValidationPipe(delegateStaffPermissionSchema)) dto: DelegateStaffPermissionRequest,
    @Req() req: Request
  ) {
    return this.adminOpsService.delegateStaffPermission(
      actor,
      staffUserId,
      dto.permissionKey,
      dto.enabled,
      extractMeta(req)
    );
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('audit.read')
  @Get('admin/audit-logs')
  @ApiOperation({ summary: 'Search immutable audit history' })
  searchAuditLogs(@Query(new ZodValidationPipe(auditLogQuerySchema)) query: AuditLogQuery) {
    return this.adminOpsService.searchAuditLogs(query);
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Get('admin/staff')
  @ApiOperation({ summary: 'List STAFF accounts with district scopes and delegated permissions' })
  listStaffDirectory() {
    return this.adminOpsService.listStaffDirectory();
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Get('admin/partners')
  @ApiOperation({ summary: 'List Franchise and Independent Network Partner governance directory' })
  listPartnerDirectory(@Query(new ZodValidationPipe(adminPartnersQuerySchema)) query: AdminPartnersQuery) {
    return this.adminOpsService.listPartnerDirectory(query);
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('audit.read')
  @Get('admin/system-health')
  @ApiOperation({ summary: 'Platform infrastructure readiness and pending governance queues' })
  getSystemHealth() {
    return this.adminOpsService.getSystemHealth();
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('audit.read')
  @Get('admin/dashboard/overview')
  @ApiOperation({
    summary: 'Unified admin dashboard KPI metrics across users, farms, districts, bookings, finance, and queues',
  })
  getDashboardOverview() {
    return this.adminOpsService.getDashboardOverview();
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Get('ops/dddps')
  @ApiOperation({ summary: 'List DDDP profiles (district-scoped for Staff)' })
  listDddps(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(opsDddpsQuerySchema)) query: OpsDddpsQuery
  ) {
    return this.dddpOpsService.listDddpProfiles(actor, query);
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Get('ops/dddp-requests')
  @ApiOperation({ summary: 'List DDDP support requests and active farm-DDDP assignments' })
  listDddpRequests(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(opsDddpRequestsQuerySchema)) query: OpsDddpRequestsQuery
  ) {
    return this.dddpOpsService.listDddpRequestsAndActiveAssignments(actor, query);
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Get('admin/dddp-users')
  @ApiOperation({ summary: 'List users holding the DDDP role and their profile status' })
  listDddpUsers() {
    return this.dddpOpsService.listDddpUsersForSetup();
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Post('admin/dddps')
  @ApiOperation({ summary: 'Create a DDDP profile bound to one district (non-partner only)' })
  createDddpProfile(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createDddpProfileSchema)) dto: CreateDddpProfileRequest,
    @Req() req: Request
  ) {
    return this.dddpOpsService.createDddpProfile(actor, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Patch('admin/dddps/:id/status')
  @ApiOperation({ summary: 'Update DDDP profile status (closes active assignments if inactive/suspended)' })
  updateDddpStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) dddpProfileId: string,
    @Body(new ZodValidationPipe(updateDddpStatusSchema)) dto: UpdateDddpStatusRequest,
    @Req() req: Request
  ) {
    return this.dddpOpsService.updateDddpStatus(actor, dddpProfileId, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Patch('admin/dddps/:id/district')
  @ApiOperation({ summary: 'Move a DDDP profile to another district when it has no active farm assignments' })
  updateDddpDistrict(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) dddpProfileId: string,
    @Body(new ZodValidationPipe(updateDddpDistrictSchema)) dto: UpdateDddpDistrictRequest,
    @Req() req: Request
  ) {
    return this.dddpOpsService.updateDddpDistrict(actor, dddpProfileId, dto, extractMeta(req));
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('dddp.assign')
  @Post('ops/dddp-requests/:id/reject')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reject a pending farmer DDDP support request with an audit reason' })
  rejectDddpRequest(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) requestId: string,
    @Body(new ZodValidationPipe(rejectDddpRequestSchema)) dto: RejectDddpRequest,
    @Req() req: Request
  ) {
    return this.dddpOpsService.rejectDddpRequest(actor, requestId, dto, extractMeta(req));
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('dddp.assign')
  @Post('ops/farms/:id/dddp-assign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Assign or reassign a same-district ACTIVE DDDP to a farm' })
  assignFarmDddp(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(assignFarmDddpSchema)) dto: AssignFarmDddpRequest,
    @Req() req: Request
  ) {
    return this.dddpOpsService.assignFarmDddp(actor, farmId, dto, extractMeta(req));
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('dddp.reassign')
  @Post('ops/farms/:id/dddp-unassign')
  @HttpCode(200)
  @ApiOperation({ summary: 'End an active DDDP assignment for a farm preserving history' })
  unassignFarmDddp(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) farmId: string,
    @Body(new ZodValidationPipe(unassignFarmDddpSchema)) dto: UnassignFarmDddpRequest,
    @Req() req: Request
  ) {
    return this.dddpOpsService.unassignFarmDddp(actor, farmId, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @Get('admin/catalogues')
  @ApiOperation({ summary: 'List bilingual reference catalogue items (categories, activities, facilities)' })
  listAdminCatalogues(
    @Query(new ZodValidationPipe(adminCataloguesQuerySchema)) query: AdminCataloguesQuery
  ) {
    return this.adminGovernanceService.listCatalogues({ ...query, includeUsage: true });
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @Post('admin/catalogues')
  @ApiOperation({ summary: 'Create a reference catalogue preset item' })
  createCatalogueItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertCatalogueItemSchema)) dto: UpsertCatalogueItemRequest,
    @Req() req: Request
  ) {
    return this.adminGovernanceService.createCatalogueItem(actor, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @Patch('admin/catalogues/:id')
  @ApiOperation({ summary: 'Update or toggle active state of a reference catalogue item' })
  updateCatalogueItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) itemId: string,
    @Body(new ZodValidationPipe(updateCatalogueItemSchema)) dto: UpdateCatalogueItemRequest,
    @Req() req: Request
  ) {
    return this.adminGovernanceService.updateCatalogueItem(actor, itemId, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @Delete('admin/catalogues/:id')
  @ApiOperation({ summary: 'Delete an unused reference catalogue item' })
  deleteCatalogueItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) itemId: string,
    @Req() req: Request
  ) {
    return this.adminGovernanceService.deleteCatalogueItem(actor, itemId, extractMeta(req));
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Get('ops/tickets')
  @ApiOperation({ summary: 'List moderation appeals, safety incidents, and complaints' })
  listOpsTickets(
    @CurrentUser() actor: AuthenticatedUser,
    @Query(new ZodValidationPipe(governanceTicketsQuerySchema)) query: GovernanceTicketsQuery
  ) {
    return this.adminGovernanceService.listOpsTickets(actor, query);
  }

  @RequireRoles('STAFF', 'ADMIN')
  @RequirePermissions('farm.review')
  @Patch('ops/tickets/:id/status')
  @ApiOperation({ summary: 'Triage, resolve, or dismiss a governance ticket with audit trail' })
  updateTicketStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) ticketId: string,
    @Body(new ZodValidationPipe(updateGovernanceTicketStatusSchema))
    dto: UpdateGovernanceTicketStatusRequest,
    @Req() req: Request
  ) {
    return this.adminGovernanceService.updateTicketStatus(actor, ticketId, dto, extractMeta(req));
  }

  @RequireRoles('ADMIN')
  @RequirePermissions('user.manage')
  @Put('admin/partners/:userId/franchise-compliance')
  @ApiOperation({
    summary: 'Record franchise agreement, training, inspection, and compliance status (Franchise Partners only)',
  })
  upsertFranchiseCompliance(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId', ParseUUIDPipe) partnerUserId: string,
    @Body(new ZodValidationPipe(upsertFranchiseComplianceSchema))
    dto: UpsertFranchiseComplianceRequest,
    @Req() req: Request
  ) {
    return this.adminGovernanceService.upsertFranchiseCompliance(
      actor,
      partnerUserId,
      dto,
      extractMeta(req)
    );
  }
}

@ApiTags('governance-tickets')
@ApiBearerAuth()
@Authenticated()
@Controller('governance/tickets')
export class GovernanceTicketsController {
  constructor(
    @Inject(AdminGovernanceService) private readonly adminGovernanceService: AdminGovernanceService
  ) {}

  @Post()
  @ApiOperation({ summary: 'Submit a moderation appeal, safety incident, or complaint' })
  createTicket(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGovernanceTicketSchema)) dto: CreateGovernanceTicketRequest,
    @Req() req: Request
  ) {
    return this.adminGovernanceService.createGovernanceTicket(actor, dto, extractMeta(req));
  }

  @Get('mine')
  @ApiOperation({ summary: 'List governance tickets submitted by the current user' })
  listMyTickets(@CurrentUser() actor: AuthenticatedUser) {
    return this.adminGovernanceService.listMyTickets(actor);
  }
}
