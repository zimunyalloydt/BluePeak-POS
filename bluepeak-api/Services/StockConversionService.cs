using System.Data;
using System.Security.Claims;
using bluepeak_api.Data;
using bluepeak_api.DTOs.Inventory;
using bluepeak_api.Interfaces;
using bluepeak_api.Models;
using Microsoft.EntityFrameworkCore;

namespace bluepeak_api.Services;

public class StockConversionService : IStockConversionService
{
    private readonly AppDbContext _context;
    private readonly IOrganisationContext _organisationContext;
    private readonly IPermissionService _permissionService;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public StockConversionService(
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

    private async Task<int> GetAuthorisedUserIdAsync()
    {
        var user = _httpContextAccessor.HttpContext?.User;

        if (user?.Identity?.IsAuthenticated != true)
        {
            throw new UnauthorizedAccessException(
                "Authentication is required.");
        }

        var userIdClaim =
            user.FindFirst(ClaimTypes.NameIdentifier)?.Value;

        if (!int.TryParse(userIdClaim, out var userId) || userId <= 0)
        {
            throw new UnauthorizedAccessException(
                "The authenticated user ID is invalid.");
        }

        var hasPermission =
            await _permissionService.HasPermissionAsync(
                userId,
                "Manage Products");

        if (!hasPermission)
        {
            throw new UnauthorizedAccessException(
                "You do not have permission to convert stock.");
        }

        return userId;
    }

    public Task<StockConversionDto> BreakAsync(
        CreateStockConversionDto dto)
    {
        return ConvertAsync(dto, "Break");
    }

    public Task<StockConversionDto> BuildAsync(
        CreateStockConversionDto dto)
    {
        return ConvertAsync(dto, "Build");
    }

    private async Task<StockConversionDto> ConvertAsync(
        CreateStockConversionDto dto,
        string conversionType)
    {
        var userId = await GetAuthorisedUserIdAsync();

        var organisationId = _organisationContext.OrganisationId;

        if (organisationId <= 0)
        {
            throw new InvalidOperationException(
                "A valid organisation context is required.");
        }

        if (dto.ParentProductId <= 0 ||
            dto.ChildProductId <= 0)
        {
            throw new ArgumentException(
                "Valid product IDs are required.");
        }

        if (dto.ParentProductId == dto.ChildProductId)
        {
            throw new ArgumentException(
                "Parent and child products must be different.");
        }

        if (dto.ParentQuantity <= 0)
        {
            throw new ArgumentException(
                "Conversion quantity must be greater than zero.");
        }

        var strategy =
            _context.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync(async () =>
        {
            // Ensure execution-strategy retries start cleanly.
            _context.ChangeTracker.Clear();

            await using var transaction =
                await _context.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable);

            try
            {
                // Load both products belonging to this organisation.
                var products = await _context.Products
                    .Where(p =>
                        p.OrganisationId == organisationId &&
                        p.IsActive &&
                        (p.ProductId == dto.ParentProductId ||
                         p.ProductId == dto.ChildProductId))
                    .OrderBy(p => p.ProductId)
                    .ToListAsync();

                var parent = products.FirstOrDefault(
                    p => p.ProductId == dto.ParentProductId);

                var child = products.FirstOrDefault(
                    p => p.ProductId == dto.ChildProductId);

                if (parent == null || child == null)
                {
                    throw new InvalidOperationException(
                        "Both products must exist, be active, " +
                        "and belong to your organisation.");
                }

                // Packaging conversions initially operate on
                // independently stocked SingleUnit products.
                if (parent.StockType != "SingleUnit" ||
                    child.StockType != "SingleUnit")
                {
                    throw new InvalidOperationException(
                        "Stock conversion currently requires both " +
                        "products to use SingleUnit stock.");
                }

                // Find the active direct packaging relationship.
                var relationship =
                    await _context.ProductRelationships
                        .FirstOrDefaultAsync(r =>
                            r.OrganisationId == organisationId &&
                            r.ParentProductId == parent.ProductId &&
                            r.ChildProductId == child.ProductId &&
                            r.IsActive);

                if (relationship == null)
                {
                    throw new InvalidOperationException(
                        "No active packaging relationship exists " +
                        "between these products.");
                }

                if (relationship.UnitsPerParent <= 0)
                {
                    throw new InvalidOperationException(
                        "The packaging conversion ratio is invalid.");
                }

                int parentQuantity = dto.ParentQuantity;

                int childQuantity = checked(
                    parentQuantity * relationship.UnitsPerParent);

                int parentBefore = parent.QuantityInStock;
                int childBefore = child.QuantityInStock;

                int parentAfter;
                int childAfter;

                if (conversionType == "Break")
                {
                    if (parentBefore < parentQuantity)
                    {
                        throw new InvalidOperationException(
                            $"Insufficient stock of {parent.ProductName}. " +
                            $"Required: {parentQuantity}. " +
                            $"Available: {parentBefore}.");
                    }

                    parentAfter = checked(
                        parentBefore - parentQuantity);

                    childAfter = checked(
                        childBefore + childQuantity);
                }
                else
                {
                    if (childBefore < childQuantity)
                    {
                        throw new InvalidOperationException(
                            $"Insufficient stock of {child.ProductName}. " +
                            $"Required: {childQuantity}. " +
                            $"Available: {childBefore}.");
                    }

                    parentAfter = checked(
                        parentBefore + parentQuantity);

                    childAfter = checked(
                        childBefore - childQuantity);
                }

                // Update both product stocks.
                parent.QuantityInStock = parentAfter;
                child.QuantityInStock = childAfter;

                var conversion = new StockConversion
                {
                    OrganisationId = organisationId,

                    ConversionType = conversionType,

                    ParentProductId = parent.ProductId,
                    ChildProductId = child.ProductId,

                    ParentQuantity = parentQuantity,

                    UnitsPerParent = relationship.UnitsPerParent,

                    ChildQuantity = childQuantity,

                    PerformedByUserId = userId,

                    Notes = dto.Notes?.Trim(),

                    CreatedAt = DateTime.UtcNow
                };

                await _context.StockConversions.AddAsync(conversion);

                // Parent stock movement.
                var parentMovement = new StockMovement
                {
                    OrganisationId = organisationId,

                    ProductId = parent.ProductId,

                    QuantityChange = conversionType == "Break"
                        ? -parentQuantity
                        : parentQuantity,

                    StockBefore = parentBefore,
                    StockAfter = parentAfter,

                    MovementType = conversionType == "Break"
                        ? "ConversionBreak"
                        : "ConversionBuild",

                    Reference = "StockConversion",

                    Notes = $"{conversionType}: {parentQuantity} " +
                            $"{parent.ProductName}",

                    PerformedByUserId = userId,

                    CreatedAt = DateTime.UtcNow
                };

                // Child stock movement.
                var childMovement = new StockMovement
                {
                    OrganisationId = organisationId,

                    ProductId = child.ProductId,

                    QuantityChange = conversionType == "Break"
                        ? childQuantity
                        : -childQuantity,

                    StockBefore = childBefore,
                    StockAfter = childAfter,

                    MovementType = conversionType == "Break"
                        ? "ConversionBreak"
                        : "ConversionBuild",

                    Reference = "StockConversion",

                    Notes = $"{conversionType}: {childQuantity} " +
                            $"{child.ProductName}",

                    PerformedByUserId = userId,

                    CreatedAt = DateTime.UtcNow
                };

                // Establish the conversion relationship first.
                await _context.SaveChangesAsync();

                parentMovement.StockConversionId =
                    conversion.StockConversionId;

                childMovement.StockConversionId =
                    conversion.StockConversionId;

                await _context.StockMovements.AddRangeAsync(
                    parentMovement,
                    childMovement);

                await _context.SaveChangesAsync();

                await transaction.CommitAsync();

                return MapToDto(conversion, parent, child);
            }
            catch
            {
                await transaction.RollbackAsync();
                _context.ChangeTracker.Clear();
                throw;
            }
        });
    }

    public async Task<IEnumerable<StockConversionDto>>
        GetHistoryAsync()
    {
        await GetAuthorisedUserIdAsync();

        var organisationId = _organisationContext.OrganisationId;

        var conversions = await _context.StockConversions
            .Where(c => c.OrganisationId == organisationId)
            .OrderByDescending(c => c.CreatedAt)
            .Take(100)
            .ToListAsync();

        var productIds = conversions
            .SelectMany(c => new[]
            {
                c.ParentProductId,
                c.ChildProductId
            })
            .Distinct()
            .ToList();

        var products = await _context.Products
            .Where(p =>
                p.OrganisationId == organisationId &&
                productIds.Contains(p.ProductId))
            .ToDictionaryAsync(p => p.ProductId);

        return conversions.Select(c =>
            MapToDto(
                c,
                products.GetValueOrDefault(c.ParentProductId),
                products.GetValueOrDefault(c.ChildProductId)));
    }

    public async Task<StockConversionDto?> GetByIdAsync(int id)
    {
        await GetAuthorisedUserIdAsync();

        var organisationId = _organisationContext.OrganisationId;

        var conversion = await _context.StockConversions
            .FirstOrDefaultAsync(c =>
                c.StockConversionId == id &&
                c.OrganisationId == organisationId);

        if (conversion == null)
            return null;

        var products = await _context.Products
            .Where(p =>
                p.OrganisationId == organisationId &&
                (p.ProductId == conversion.ParentProductId ||
                 p.ProductId == conversion.ChildProductId))
            .ToDictionaryAsync(p => p.ProductId);

        products.TryGetValue(
            conversion.ParentProductId,
            out var parent);

        products.TryGetValue(
            conversion.ChildProductId,
            out var child);

        return MapToDto(conversion, parent, child);
    }

    private static StockConversionDto MapToDto(
        StockConversion conversion,
        Product? parent,
        Product? child)
    {
        return new StockConversionDto
        {
            StockConversionId = conversion.StockConversionId,

            ConversionType = conversion.ConversionType,

            ParentProductId = conversion.ParentProductId,

            ParentProductName =
                parent?.ProductName ?? "Unavailable product",

            ChildProductId = conversion.ChildProductId,

            ChildProductName =
                child?.ProductName ?? "Unavailable product",

            ParentQuantity = conversion.ParentQuantity,

            UnitsPerParent = conversion.UnitsPerParent,

            ChildQuantity = conversion.ChildQuantity,

            PerformedByUserId = conversion.PerformedByUserId,

            Notes = conversion.Notes,

            CreatedAt = conversion.CreatedAt
        };
    }
}
