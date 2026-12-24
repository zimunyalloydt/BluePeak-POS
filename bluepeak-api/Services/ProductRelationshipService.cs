using System.Security.Claims;
using bluepeak_api.Data;
using bluepeak_api.DTOs.Inventory;
using bluepeak_api.Interfaces;
using bluepeak_api.Models;
using Microsoft.EntityFrameworkCore;

namespace bluepeak_api.Services;

public class ProductRelationshipService : IProductRelationshipService
{
    private readonly AppDbContext _context;
    private readonly IOrganisationContext _organisationContext;
    private readonly IPermissionService _permissionService;
    private readonly IHttpContextAccessor _httpContextAccessor;

    public ProductRelationshipService(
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

        var hasPermission = await _permissionService.HasPermissionAsync(
            userId,
            "Manage Products");

        if (!hasPermission)
        {
            throw new UnauthorizedAccessException(
                "You do not have permission to manage product relationships.");
        }

        return userId;
    }

    public async Task<ProductRelationshipDto> CreateAsync(
        CreateProductRelationshipDto dto)
    {
        await GetAuthorisedUserIdAsync();

        var organisationId = _organisationContext.OrganisationId;

        if (dto.ParentProductId == dto.ChildProductId)
        {
            throw new ArgumentException(
                "A product cannot be its own packaging component.");
        }

        if (dto.UnitsPerParent <= 0)
        {
            throw new ArgumentException(
                "UnitsPerParent must be greater than zero.");
        }

        var products = await _context.Products
            .Where(p =>
                p.OrganisationId == organisationId &&
                p.IsActive &&
                (p.ProductId == dto.ParentProductId ||
                 p.ProductId == dto.ChildProductId))
            .ToListAsync();

        var parent = products.FirstOrDefault(
            p => p.ProductId == dto.ParentProductId);

        var child = products.FirstOrDefault(
            p => p.ProductId == dto.ChildProductId);

        if (parent == null || child == null)
        {
            throw new InvalidOperationException(
                "Both products must exist, be active, and belong to your organisation.");
        }

        var duplicate = await _context.ProductRelationships
            .AnyAsync(r =>
                r.OrganisationId == organisationId &&
                r.ParentProductId == dto.ParentProductId &&
                r.ChildProductId == dto.ChildProductId &&
                r.IsActive);

        if (duplicate)
        {
            throw new InvalidOperationException(
                "This packaging relationship already exists.");
        }

        // Check whether adding Parent -> Child would create a cycle.
        var relationships = await _context.ProductRelationships
            .Where(r =>
                r.OrganisationId == organisationId &&
                r.IsActive)
            .Select(r => new
            {
                r.ParentProductId,
                r.ChildProductId
            })
            .ToListAsync();

        var visited = new HashSet<int>();
        var pending = new Stack<int>();

        pending.Push(dto.ChildProductId);

        while (pending.Count > 0)
        {
            var current = pending.Pop();

            if (!visited.Add(current))
                continue;

            if (current == dto.ParentProductId)
            {
                throw new InvalidOperationException(
                    "This relationship would create a circular packaging hierarchy.");
            }

          foreach (var existingRelationship in relationships.Where(
    r => r.ParentProductId == current))
{
    pending.Push(existingRelationship.ChildProductId);
}
        }

        var relationship = new ProductRelationship
        {
            OrganisationId = organisationId,
            ParentProductId = parent.ProductId,
            ChildProductId = child.ProductId,
            UnitsPerParent = dto.UnitsPerParent,
            IsActive = true,
            CreatedAt = DateTime.UtcNow
        };

        await _context.ProductRelationships.AddAsync(relationship);
        await _context.SaveChangesAsync();

        return MapToDto(relationship, parent, child);
    }

    public async Task<IEnumerable<ProductRelationshipDto>> GetForProductAsync(
        int productId)
    {
        await GetAuthorisedUserIdAsync();

        var organisationId = _organisationContext.OrganisationId;

        var relationships = await _context.ProductRelationships
            .Include(r => r.ParentProduct)
            .Include(r => r.ChildProduct)
            .Where(r =>
                r.OrganisationId == organisationId &&
                r.IsActive &&
                (r.ParentProductId == productId ||
                 r.ChildProductId == productId))
            .ToListAsync();

        return relationships.Select(r =>
            MapToDto(
                r,
                r.ParentProduct!,
                r.ChildProduct!));
    }

    public async Task<IEnumerable<ProductRelationshipDto>> GetAllAsync()
{
    await GetAuthorisedUserIdAsync();

    var organisationId = _organisationContext.OrganisationId;

    var relationships = await _context.ProductRelationships
        .Include(r => r.ParentProduct)
        .Include(r => r.ChildProduct)
        .Where(r =>
            r.OrganisationId == organisationId &&
            r.IsActive)
        .OrderBy(r => r.ParentProduct!.ProductName)
        .ToListAsync();

    return relationships.Select(r =>
        MapToDto(
            r,
            r.ParentProduct!,
            r.ChildProduct!));
}

private static ProductRelationshipDto MapToDto(
    ProductRelationship relationship,
    Product parent,
    Product child)
{
    var unitsPerParent = Math.Max(1, relationship.UnitsPerParent);

    // The parent owns the shared stock balance.
    var totalUnits = Math.Max(0, parent.QuantityInStock);

    return new ProductRelationshipDto
    {
        ProductRelationshipId =
            relationship.ProductRelationshipId,

        ParentProductId = parent.ProductId,
        ParentProductCode = parent.ProductCode ?? string.Empty,
        ParentProductName = parent.ProductName,

        ChildProductId = child.ProductId,
        ChildProductCode = child.ProductCode ?? string.Empty,
        ChildProductName = child.ProductName,

        UnitsPerParent = unitsPerParent,

        ParentSellingPricePerPack =
            parent.SellingPricePerPack ?? 0m,

        ChildSellingPrice = child.SellingPrice,

        CostPricePerUnit = child.CostPrice ?? 0m,

        TotalUnitsInStock = totalUnits,

        PacksInStock = totalUnits / unitsPerParent,

        LooseUnitsInStock = totalUnits % unitsPerParent,

        IsActive = relationship.IsActive
    };
}
}
