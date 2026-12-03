using System.Security.Claims;
using bluepeak_api.Data;
using bluepeak_api.DTOs.Inventory;
using bluepeak_api.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace bluepeak_api.Services;

public class StockMovementService : IStockMovementService
{
    private readonly AppDbContext _context;
    private readonly IOrganisationContext _organisationContext;
    private readonly IPermissionService _permissionService;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public StockMovementService(
        AppDbContext context,
        IOrganisationContext organisationContext,
        IPermissionService permissionService,
        IHttpContextAccessor httpContextAccessor)
    {
        _context = context;
        _organisationContext = organisationContext;
        _permissionService = permissionService;
        _httpContextAccessor = httpContextAccessor;
    }

    private async Task<int> AuthoriseAsync()
    {
        var user = _httpContextAccessor.HttpContext?.User;

        if (user?.Identity?.IsAuthenticated != true)
        {
            throw new UnauthorizedAccessException(
                "Authentication is required.");
        }

        var claim = user.FindFirst(
            ClaimTypes.NameIdentifier)?.Value;

        if (!int.TryParse(claim, out var userId) || userId <= 0)
        {
            throw new UnauthorizedAccessException(
                "The authenticated user ID is invalid.");
        }

        var permitted = await _permissionService.HasPermissionAsync(
            userId,
            "Manage Products");

        if (!permitted)
        {
            throw new UnauthorizedAccessException(
                "You do not have permission to view stock movements.");
        }

        return userId;
    }

    public async Task<StockMovementHistoryDto> GetHistoryAsync(
        int? productId,
        string? movementType,
        DateTime? startDate,
        DateTime? endDate,
        int page,
        int pageSize)
    {
        await AuthoriseAsync();

        var organisationId = _organisationContext.OrganisationId;

        if (productId.HasValue && productId.Value <= 0)
        {
            throw new ArgumentException(
                "Product ID must be greater than zero.");
        }

        if (startDate.HasValue &&
            endDate.HasValue &&
            startDate.Value > endDate.Value)
        {
            throw new ArgumentException(
                "Start date cannot be later than end date.");
        }

        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _context.StockMovements
            .AsNoTracking()
            .Where(m => m.OrganisationId == organisationId);

        if (productId.HasValue)
        {
            query = query.Where(
                m => m.ProductId == productId.Value);
        }

        if (!string.IsNullOrWhiteSpace(movementType))
        {
            var type = movementType.Trim();

            query = query.Where(
                m => m.MovementType == type);
        }

        if (startDate.HasValue)
        {
            query = query.Where(
                m => m.CreatedAt >= startDate.Value);
        }

        if (endDate.HasValue)
        {
            query = query.Where(
                m => m.CreatedAt <= endDate.Value);
        }

        var totalCount = await query.CountAsync();

        var movements = await query
            .OrderByDescending(m => m.CreatedAt)
            .ThenByDescending(m => m.StockMovementId)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(m => new
            {
                m.StockMovementId,
                m.ProductId,
                ProductCode = m.Product!.ProductCode,
                ProductName = m.Product!.ProductName,
                m.MovementType,
                m.QuantityChange,
                m.StockBefore,
                m.StockAfter,
                m.Reference,
                m.Notes,
                m.PerformedByUserId,
                m.CreatedAt
            })
            .ToListAsync();

        var userIds = movements
            .Select(m => m.PerformedByUserId)
            .Distinct()
            .ToList();

        var users = await _context.Users
            .AsNoTracking()
            .Where(u =>
                u.OrganisationId == organisationId &&
                userIds.Contains(u.UserId))
            .Select(u => new
            {
                u.UserId,
                u.FirstName,
                u.LastName
            })
            .ToDictionaryAsync(
                u => u.UserId,
                u => (u.FirstName + " " + u.LastName).Trim());

        var items = movements.Select(m =>
            new StockMovementDto
            {
                StockMovementId = m.StockMovementId,

                ProductId = m.ProductId,
                ProductCode = m.ProductCode ?? string.Empty,
                ProductName = m.ProductName ?? string.Empty,

                MovementType = m.MovementType,

                QuantityChange = m.QuantityChange,
                StockBefore = m.StockBefore,
                StockAfter = m.StockAfter,

                Reference = m.Reference,
                Notes = m.Notes,

                PerformedByUserId = m.PerformedByUserId,
                PerformedByName = users.TryGetValue(
                    m.PerformedByUserId,
                    out var name)
                        ? name
                        : "Unknown user",

                CreatedAt = m.CreatedAt
            }).ToList();

        return new StockMovementHistoryDto
        {
            Items = items,
            Page = page,
            PageSize = pageSize,
            TotalCount = totalCount,
            TotalPages = (int)Math.Ceiling(
                totalCount / (double)pageSize)
        };
    }
}
