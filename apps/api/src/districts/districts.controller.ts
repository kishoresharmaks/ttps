import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  AssignStaffDistrictsRequest,
  assignStaffDistrictsSchema,
  CreateDistrictRequest,
  createDistrictSchema,
  DeleteDistrictRequest,
  deleteDistrictSchema,
  UpdateDistrictRequest,
  updateDistrictSchema,
  UpdateDistrictStateRequest,
  updateDistrictStateSchema,
} from '@ttps/shared';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CurrentUser,
  Public,
  RequireMfa,
  RequirePermissions,
  RequireRoles,
} from '../auth/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { DistrictsService } from './districts.service';

@ApiTags('districts')
@Controller()
export class DistrictsController {
  constructor(@Inject(DistrictsService) private readonly districtsService: DistrictsService) {}

  @Public()
  @Get('districts')
  @ApiOperation({ summary: 'List public LIVE districts' })
  listLiveDistricts() {
    return this.districtsService.listPublicLiveDistricts();
  }

  @ApiBearerAuth()
  @RequireRoles('FARMER', 'FRANCHISE_PARTNER', 'INDEPENDENT_PARTNER', 'ADMIN')
  @Get('districts/onboarding')
  @ApiOperation({ summary: 'List ONBOARDING and LIVE districts eligible for farm creation' })
  listOnboardingDistricts(@CurrentUser() user: AuthenticatedUser) {
    if (user.roles.includes('ADMIN') && !user.mfaVerified) {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Admin must verify MFA before accessing onboarding districts',
      });
    }
    return this.districtsService.listOnboardingDistricts();
  }

  @ApiBearerAuth()
  @RequireRoles('STAFF')
  @RequireMfa()
  @Get('staff/districts')
  @ApiOperation({ summary: 'List districts within the current Staff user scope' })
  listStaffDistricts(@CurrentUser() user: AuthenticatedUser) {
    return this.districtsService.listStaffScopedDistricts(user.districtScopes);
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @RequireMfa()
  @Get('admin/districts')
  @ApiOperation({ summary: 'List all districts with farm counts (Admin)' })
  listAdminDistricts() {
    return this.districtsService.listAllDistrictsForAdmin();
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @RequireMfa()
  @Post('admin/districts')
  @ApiOperation({ summary: 'Create a district with bilingual names and state' })
  createDistrict(
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createDistrictSchema)) dto: CreateDistrictRequest,
    @Req() req: Request
  ) {
    return this.districtsService.createDistrict(actor, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @RequireMfa()
  @Patch('admin/districts/:id/state')
  @ApiOperation({ summary: 'Change district state (CLOSED | ONBOARDING | LIVE) with audit reason' })
  updateDistrictState(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) districtId: string,
    @Body(new ZodValidationPipe(updateDistrictStateSchema)) dto: UpdateDistrictStateRequest,
    @Req() req: Request
  ) {
    return this.districtsService.updateDistrictState(actor, districtId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @RequireMfa()
  @Patch('admin/districts/:id')
  @ApiOperation({ summary: 'Edit district code and bilingual names with audit reason' })
  updateDistrict(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) districtId: string,
    @Body(new ZodValidationPipe(updateDistrictSchema)) dto: UpdateDistrictRequest,
    @Req() req: Request
  ) {
    return this.districtsService.updateDistrict(actor, districtId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('district.manage')
  @RequireMfa()
  @Delete('admin/districts/:id')
  @ApiOperation({ summary: 'Delete an unused district (blocked if linked to farms, DDDPs, or staff scopes)' })
  deleteDistrict(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) districtId: string,
    @Body(new ZodValidationPipe(deleteDistrictSchema)) dto: DeleteDistrictRequest,
    @Req() req: Request
  ) {
    return this.districtsService.deleteDistrict(actor, districtId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }

  @ApiBearerAuth()
  @RequireRoles('ADMIN')
  @RequirePermissions('role.manage')
  @RequireMfa()
  @Put('admin/staff/:id/districts')
  @ApiOperation({ summary: 'Assign district scope to a STAFF account' })
  assignStaffDistricts(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) staffUserId: string,
    @Body(new ZodValidationPipe(assignStaffDistrictsSchema)) dto: AssignStaffDistrictsRequest,
    @Req() req: Request
  ) {
    return this.districtsService.assignStaffDistricts(actor, staffUserId, dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
  }
}
