namespace Prime.Api.DTOs;

public record PagedResultDto<T>(
    List<T> Items,
    int TotalCount,
    int Page,
    int PageSize);

public record UrgentRequisitionDto(
    int Id,
    string Identifier,
    string Title,
    string ClientName,
    string ClientCompanyName,
    DateTime DueDate,
    string Status,
    int DaysLeft,
    string? NextAction = null);

public record UserRecentActivityDto(
    int Id,
    int RequisitionId,
    string Identifier,
    string Action,
    string? StatusFrom,
    string? StatusTo,
    string? Notes,
    DateTime CreatedAt,
    string? ActorDisplayName);

public record ClientDto(
    int Id,
    string Name,
    string CompanyName,
    bool IsActive,
    string? PrimaryContactName,
    string? PrimaryContactPhone,
    string? Email,
    DateTime CreatedAt,
    int OpenRequisitions,
    int TotalRequisitions,
    int WonCount,
    int LostCount,
    double WinRate);

public record RecentUserDto(
    int Id,
    string Username,
    string DisplayName,
    string Role,
    bool IsActive,
    DateTime? LastLoginAt);

public record TopClientDto(
    int Id,
    string Name,
    int TotalRequisitions,
    int WonCount);

public record DashboardStatsDto(
    int OpenCount,
    int NewCount,
    int ReviewCount,
    int ProcessingCount,
    int OverdueCount,
    int SubmittedCount,
    int ArchivedCount,
    int WonCount,
    int LostCount,
    int CancelledCount,
    int TotalCount,
    double WinRate,
    List<UrgentRequisitionDto> OverdueRequisitions,
    List<SectorBreakdownDto> SectorBreakdown,
    List<ClientBreakdownDto> ClientBreakdown,
    int TotalUsers,
    int ActiveUsers,
    int TotalClients,
    int ActiveClients,
    List<RecentUserDto> RecentUsers,
    List<TopClientDto> TopClients);

public record SectorBreakdownDto(
    string SectorCode,
    string SectorName,
    int Total,
    int Open);

public record ClientBreakdownDto(
    int ClientId,
    string ClientName,
    int Total,
    int Open,
    int Won);

public record UserDashboardStatsDto(
    int MyActiveRequisitions,
    int MyDrafts,
    int AwaitingReview,
    int AwaitingClientResponse,
    int ReviseCount,
    int OverdueCount,
    int WonCount,
    int LostCount,
    double WinRate,
    List<UrgentRequisitionDto> ActionRequired);

public record TeamMemberStatsDto(
    int UserId,
    string DisplayName,
    int OpenRequisitions,
    int ReviseCount,
    int SubmittedCount,
    int WonCount,
    double WinRate);

public record ManagerDashboardStatsDto(
    int TeamVolume,
    int PendingReview,
    double TeamWinRate,
    int WonCount,
    int LostCount,
    List<TeamMemberStatsDto> TeamPerformance,
    List<UrgentRequisitionDto> PendingReviews);

public record AdminDashboardStatsDto(
    int TotalUsers,
    int ActiveUsers,
    int InactiveUsers,
    int AdminCount,
    int ManagerCount,
    int UserCount,
    int TotalClients,
    int ActiveClients,
    List<RecentUserDto> RecentUsers,
    List<TopClientDto> TopClients);

public record WorkflowCountsDto(
    int Review,
    int Archive);

public record TableCountsDto(
    int Users,
    int ActiveUsers,
    int Clients,
    int Requisitions,
    int AuditLogs,
    int Attachments,
    int ClientResponseRounds,
    int Notifications,
    int Permissions,
    int RequisitionSequences,
    int RolePermissions,
    int UserPermissions,
    int BackupRecords);

public record SystemHealthDto(
    string Status,
    string DatabaseProvider,
    long DatabaseLatencyMs,
    string? DatabaseError,
    string ServerUptime,
    string Environment,
    TableCountsDto TableCounts,
    DateTime? LastBackupAt,
    string? LastBackupNote,
    DateTime CheckedAt,
    DateTime ServerStartedAt);

public record BackupHistoryDto(
    int Id,
    DateTime CreatedAt,
    int? CreatedById,
    string Notes,
    long FileSize);

public record BackupHistoryResponseDto(
    int TotalCount,
    List<BackupHistoryDto> Items);