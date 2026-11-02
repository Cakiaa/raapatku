import { Global, Module } from '@nestjs/common'
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core'
import { PrismaService } from './core/prisma.service'
import { Gate } from './core/gate'
import { RapatkuGuard } from './core/guards'
import { ApiExceptionFilter, SessionPersistInterceptor } from './core/http'
import { AuditLogger } from './core/audit.service'
import { NotificationService } from './core/notification.service'
import { StorageService } from './core/storage.service'
import { MeetingLinkService } from './services/meeting-link.service'
import { MeetingLetterService } from './services/meeting-letter'
import { MeetingService } from './services/meeting.service'
import { AttendanceService } from './services/attendance.service'
import { MinuteService } from './services/minute.service'
import { UserService } from './services/user.service'
import { UserImportService } from './services/user-import.service'
import { AuthService } from './services/auth.service'
import { ReportService } from './services/report.service'
import { DashboardService } from './services/dashboard.service'
import { ExportService } from './services/export.service'
import { ScheduledTasks } from './services/scheduled-tasks.service'
import { ArchiveService } from './services/archive.service'
import { MinuteApiService } from './services/minute-api.service'
import { AuthController, SystemController } from './http/system.controller'
import { AuditLogController, DashboardController, NotificationController, ReferenceController } from './http/account.controller'
import { DepartmentController, PositionController, UserController } from './http/users.controller'
import { MeetingAttachmentController, MeetingController } from './http/meetings.controller'
import { AttendanceController } from './http/attendance.controller'
import { PublicMeetingController } from './http/meeting-link.controller'
import { MinuteController } from './http/minutes.controller'
import { FollowUpController } from './http/followups.controller'
import { ReportController } from './http/reports.controller'

const core = [PrismaService, Gate, AuditLogger, NotificationService, StorageService]
const services = [
  MeetingLinkService, MeetingLetterService,
  MeetingService, AttendanceService, MinuteService, UserService, UserImportService, AuthService, ReportService, DashboardService, ExportService,
  ArchiveService, MinuteApiService, ScheduledTasks,
]

/** Layanan domain tanpa HTTP (dipakai juga oleh CLI: scheduler, seeder). */
@Global()
@Module({ providers: [...core, ...services], exports: [...core, ...services] })
export class DomainModule {}

@Module({
  imports: [DomainModule],
  controllers: [
    SystemController, AuthController, ReferenceController, NotificationController, DashboardController, AuditLogController,
    UserController, DepartmentController, PositionController,
    MeetingController, MeetingAttachmentController,
    AttendanceController, PublicMeetingController, MinuteController, FollowUpController, ReportController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RapatkuGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: SessionPersistInterceptor },
  ],
})
export class AppModule {}
