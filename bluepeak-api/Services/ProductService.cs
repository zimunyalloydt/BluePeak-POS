using bluepeak_api.DTOs.Products;
using bluepeak_api.Interfaces;
using bluepeak_api.Models;
using bluepeak_api.Data;
using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using System.IO;

namespace bluepeak_api.Services;

public class ProductService : IProductService
{
private readonly IProductRepository _repository;
private readonly AppDbContext _context;
private readonly IOrganisationContext _organisationContext;

private readonly IPermissionService _permissionService;
private readonly IHttpContextAccessor _httpContextAccessor;

public ProductService(
    IProductRepository repository,
    AppDbContext context,
    IOrganisationContext organisationContext,
    IPermissionService permissionService,
    IHttpContextAccessor httpContextAccessor)
{
    _repository = repository;
    _context = context;
    _organisationContext = organisationContext;
    _permissionService = permissionService;
    _httpContextAccessor = httpContextAccessor;
}
private int CurrentOrganisationId =>
    _organisationContext.OrganisationId;

    private async Task<int> EnsureManageProductsPermissionAsync()
{
    var user = _httpContextAccessor.HttpContext?.User;

    if (user?.Identity?.IsAuthenticated != true)
    {
        throw new UnauthorizedAccessException(
            "Authentication is required.");
    }

    var userIdClaim = user.FindFirst(ClaimTypes.NameIdentifier)?.Value;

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
        "You do not have permission to manage products.");
}

return userId;
}

private int GetCurrentUserId()
{
    var user = _httpContextAccessor.HttpContext?.User;

    var userIdClaim =
        user?.FindFirst(ClaimTypes.NameIdentifier)?.Value;

    if (!int.TryParse(userIdClaim, out var userId) ||
        userId <= 0)
    {
        throw new UnauthorizedAccessException(
            "Unable to identify the authenticated user.");
    }

    return userId;
}
public async Task<IEnumerable<ProductDto>> GetAllAsync()
{
    var products = (
        await _repository.GetAllByOrganisationAsync(
            CurrentOrganisationId)).ToList();

    return await MapProductsToDtosAsync(products);
}

public async Task<ProductDto?> GetByIdAsync(int id)
{
    var product = await _repository.GetByProductIdAsync(
        id,
        CurrentOrganisationId);

    if (product == null)
        return null;

    var result = await MapProductsToDtosAsync(
        new List<Product> { product });

    return result.FirstOrDefault();
}

public async Task<IEnumerable<ProductDto>> SearchAsync(
    string search)
{
    var products = (
        await _repository.SearchAsync(
            search ?? string.Empty,
            CurrentOrganisationId)).ToList();

    return await MapProductsToDtosAsync(products);
}
public async Task<ProductDto?> CreateAsync(CreateProductDto dto)
{
    await EnsureManageProductsPermissionAsync();
    Console.WriteLine("========== CREATE PRODUCT ==========");
    if (dto.Image == null)
    {
        Console.WriteLine("IMAGE IS NULL");
    }
    else
    {
        Console.WriteLine($"IMAGE RECEIVED: {dto.Image.FileName}");
        Console.WriteLine($"SIZE: {dto.Image.Length}");
    }
    var organisationId = CurrentOrganisationId;
    // Product codes must be unique within the organisation.
    if (await _repository.ProductCodeExistsAsync(
            dto.ProductCode,
            organisationId))
    {
        return null;
    }
    string? imagePath = null;
    if (dto.Image != null)
    {
        var uploads = Path.Combine(
            Directory.GetCurrentDirectory(),
            "wwwroot",
            "products");
        Directory.CreateDirectory(uploads);
        var fileName =
            Guid.NewGuid().ToString() +
            Path.GetExtension(dto.Image.FileName);
        var fullPath = Path.Combine(uploads, fileName);
        await using (var stream = new FileStream(
            fullPath,
            FileMode.Create))
        {
            await dto.Image.CopyToAsync(stream);
        }
        imagePath = "/products/" + fileName;
    }
 // Validate stock configuration.
if (dto.StockType != "SingleUnit" && dto.StockType != "Pack")
{
    throw new ArgumentException(
        "StockType must be SingleUnit or Pack.");
}

if (dto.StockType == "Pack" && dto.UnitsPerPack <= 0)
{
    throw new ArgumentException(
        "UnitsPerPack must be greater than zero.");
}

if (dto.SellingPrice < 0 ||
    (dto.SellingPricePerPack.HasValue &&
     dto.SellingPricePerPack.Value < 0) ||
    (dto.CostPrice.HasValue && dto.CostPrice.Value < 0))
{
    throw new ArgumentException(
        "Product prices cannot be negative.");
}

if (dto.StockType == "Pack" &&
    (!dto.PackQuantity.HasValue || dto.PackQuantity.Value < 0))
{
    throw new ArgumentException(
        "A valid PackQuantity is required for pack products.");
}

int initialStock = dto.StockType == "Pack"
    ? checked(dto.PackQuantity!.Value * dto.UnitsPerPack)
    : dto.QuantityInStock;

if (initialStock < 0)
{
    throw new ArgumentException(
        "Stock quantity cannot be negative.");
}

var product = new Product
{
    ProductCode = dto.ProductCode,
    ProductName = dto.ProductName,
    Barcode = dto.Barcode,

    SellingPrice = dto.SellingPrice,
    SellingPricePerPack = dto.SellingPricePerPack,
    CostPrice = dto.CostPrice,

    StockType = dto.StockType,
    UnitsPerPack = dto.StockType == "Pack"
        ? dto.UnitsPerPack
        : 1,

    QuantityInStock = initialStock,

    IsActive = dto.IsActive,
    ImageUrl = imagePath,
    OrganisationId = organisationId
};
    await _repository.AddAsync(product);
    await _repository.SaveChangesAsync();
    return (await MapProductsToDtosAsync(
    new List<Product> { product })).First();
}
public async Task<ProductDto?> UpdateAsync(
    
    int id,
    UpdateProductDto dto)
{
    var userId = await EnsureManageProductsPermissionAsync();
    var organisationId = CurrentOrganisationId;

    var product = await _repository.GetByProductIdAsync(
        id,
        organisationId);

    if (product == null)
        return null;

    product.ProductName = dto.ProductName;
    product.Barcode = dto.Barcode;
    product.SellingPrice = dto.SellingPrice;
product.CostPrice = dto.CostPrice;

// Preserve existing pack pricing when older clients
// do not supply the new property.
if (dto.SellingPricePerPack.HasValue)
{
    product.SellingPricePerPack =
        dto.SellingPricePerPack.Value;
}

if (dto.StockType != null)
{
    if (dto.StockType != "SingleUnit" &&
        dto.StockType != "Pack")
    {
        throw new ArgumentException(
            "StockType must be SingleUnit or Pack.");
    }

    product.StockType = dto.StockType;
}

if (dto.UnitsPerPack.HasValue)
{
    if (dto.UnitsPerPack.Value <= 0)
    {
        throw new ArgumentException(
            "UnitsPerPack must be greater than zero.");
    }

    product.UnitsPerPack = dto.UnitsPerPack.Value;
}

// Stock must only be changed through dedicated stock
// adjustment, conversion, sale, and refund operations.
product.IsActive = dto.IsActive;

    if (dto.Image != null && dto.Image.Length > 0)
    {
        var uploads = Path.Combine(
            Directory.GetCurrentDirectory(),
            "wwwroot",
            "products");

        Directory.CreateDirectory(uploads);

        var extension = Path.GetExtension(dto.Image.FileName);
        var fileName = $"{Guid.NewGuid()}{extension}";
        var fullPath = Path.Combine(uploads, fileName);

        await using (var stream = new FileStream(
            fullPath,
            FileMode.Create))
        {
            await dto.Image.CopyToAsync(stream);
        }

        product.ImageUrl = "/products/" + fileName;
    }
    else if (!string.IsNullOrWhiteSpace(dto.ImageUrl))
    {
        product.ImageUrl = dto.ImageUrl;
    }

    _repository.Update(product);
    await _repository.SaveChangesAsync();

    return (await MapProductsToDtosAsync(
    new List<Product> { product })).First();
}

public async Task<ProductDto?> AddStockAsync(
    int productId,
    StockAdjustmentDto dto)
{
    await EnsureManageProductsPermissionAsync();

    var product = await _repository.GetByProductIdAsync(
        productId,
        CurrentOrganisationId);

    if (product == null)
        return null;

    if (dto.Quantity < 0)
    {
        throw new ArgumentException(
            "Quantity cannot be negative.");
    }

    if (dto.LooseUnits < 0)
    {
        throw new ArgumentException(
            "Loose units cannot be negative.");
    }

    int quantityToAdd;

    if (product.StockType == "Pack")
    {
        if (product.UnitsPerPack <= 0)
        {
            throw new ArgumentException(
                "Invalid units per pack configuration.");
        }

        if (dto.LooseUnits >= product.UnitsPerPack)
        {
            throw new ArgumentException(
                $"Loose units must be less than {product.UnitsPerPack}.");
        }

        if (dto.Quantity == 0 && dto.LooseUnits == 0)
        {
            throw new ArgumentException(
                "Enter at least one pack or loose unit.");
        }

        quantityToAdd = checked(
            (dto.Quantity * product.UnitsPerPack) +
            dto.LooseUnits);
    }
    else if (product.StockType == "SingleUnit")
    {
        if (dto.Quantity <= 0)
        {
            throw new ArgumentException(
                "Quantity must be greater than zero.");
        }

        if (dto.LooseUnits != 0)
        {
            throw new ArgumentException(
                "Loose units are only applicable to pack products.");
        }

        quantityToAdd = dto.Quantity;
    }
    else
    {
        throw new ArgumentException(
            "Unsupported product stock configuration.");
    }

    int userId = GetCurrentUserId();

    int stockBefore = product.QuantityInStock;

    int stockAfter = checked(
        stockBefore + quantityToAdd);

    product.QuantityInStock = stockAfter;

    string stockDescription = product.StockType == "Pack"
        ? $"Received {dto.Quantity} pack(s) and {dto.LooseUnits} loose unit(s)."
        : $"Received {dto.Quantity} individual unit(s).";

    var movement = new StockMovement
    {
        OrganisationId = CurrentOrganisationId,
        ProductId = product.ProductId,

        QuantityChange = quantityToAdd,

        StockBefore = stockBefore,
        StockAfter = stockAfter,

        MovementType = "StockReceived",

        Reference = "ManualAdjustment",

        Notes = string.IsNullOrWhiteSpace(dto.Reason)
            ? stockDescription
            : $"{stockDescription} Reason: {dto.Reason.Trim()}",

        PerformedByUserId = userId,

        CreatedAt = DateTime.UtcNow
    };

    await _context.StockMovements.AddAsync(movement);

    _repository.Update(product);

    await _repository.SaveChangesAsync();

    return (await MapProductsToDtosAsync(
    new List<Product> { product })).First();
}
public async Task<ProductDto?> RemoveStockAsync(
    int productId,
    StockAdjustmentDto dto)
{
    await EnsureManageProductsPermissionAsync();

    if (dto.Quantity <= 0)
    {
        throw new ArgumentException(
            "Quantity must be greater than zero.");
    }

    var product = await _repository.GetByProductIdAsync(
        productId,
        CurrentOrganisationId);

    if (product == null)
        return null;

    if (product.QuantityInStock < dto.Quantity)
    {
        throw new InvalidOperationException(
            $"Cannot remove {dto.Quantity} unit(s). " +
            $"Only {product.QuantityInStock} unit(s) " +
            "are currently in stock.");
    }

    int userId = GetCurrentUserId();

    int stockBefore = product.QuantityInStock;

    int stockAfter = stockBefore - dto.Quantity;

    product.QuantityInStock = stockAfter;

    var movement = new StockMovement
    {
        OrganisationId = CurrentOrganisationId,
        ProductId = product.ProductId,

        QuantityChange = -dto.Quantity,

        StockBefore = stockBefore,
        StockAfter = stockAfter,

        MovementType = "StockRemoved",

        Reference = "ManualAdjustment",

        Notes = string.IsNullOrWhiteSpace(dto.Reason)
            ? "Stock removed"
            : dto.Reason.Trim(),

        PerformedByUserId = userId,

        CreatedAt = DateTime.UtcNow
    };

    await _context.StockMovements.AddAsync(movement);

    _repository.Update(product);

    await _repository.SaveChangesAsync();

    return (await MapProductsToDtosAsync(new List<Product> { product })).First();
}
public async Task<bool> DeleteAsync(int id)
{
    await EnsureManageProductsPermissionAsync();

    var organisationId = CurrentOrganisationId;

    var product = await _repository.GetByProductIdAsync(
        id,
        organisationId
    );

    if (product == null)
        return false;

    product.IsActive = false;

    _repository.Update(product);

    await _repository.SaveChangesAsync();

    return true;
}

private async Task<List<ProductDto>> MapProductsToDtosAsync(
    List<Product> products)
{
    if (products.Count == 0)
        return new List<ProductDto>();

    int organisationId = CurrentOrganisationId;

    var productIds = products
        .Select(p => p.ProductId)
        .ToList();

    // Retrieve active relationships for the requested child products.
    var relationships = await _context.ProductRelationships
        .Where(r =>
            r.OrganisationId == organisationId &&
            r.IsActive &&
            productIds.Contains(r.ChildProductId))
        .Select(r => new
        {
            r.ChildProductId,
            r.UnitsPerParent,
            ParentStock = r.ParentProduct!.QuantityInStock,
            ParentStockType = r.ParentProduct!.StockType,
            ParentUnitsPerPack = r.ParentProduct!.UnitsPerPack,
            ParentIsActive = r.ParentProduct!.IsActive
        })
        .ToListAsync();

    var convertibleStock = new Dictionary<int, long>();

    foreach (var relationship in relationships)
    {
        if (!relationship.ParentIsActive ||
            relationship.UnitsPerParent <= 0)
            continue;

        int unitsPerPack =
            relationship.ParentStockType == "Pack"
                ? relationship.ParentUnitsPerPack
                : 1;

        if (unitsPerPack <= 0)
            continue;

        // Only complete parent SKUs can be converted.
        long availableParentSkus =
            Math.Max(0, relationship.ParentStock) / unitsPerPack;

        long childUnits =
            availableParentSkus * relationship.UnitsPerParent;

        convertibleStock.TryGetValue(
            relationship.ChildProductId,
            out long current);

        convertibleStock[relationship.ChildProductId] =
            checked(current + childUnits);
    }

    var result = new List<ProductDto>();

    foreach (var product in products)
    {
        var dto = MapToDto(product);

        convertibleStock.TryGetValue(
            product.ProductId,
            out long convertible);

        long available =
            Math.Max(0, product.QuantityInStock) + convertible;

        dto.AvailableQuantity = checked((int)available);

        result.Add(dto);
    }

    return result;
}

private static ProductDto MapToDto(Product product)
{
    int unitsPerPack = Math.Max(1, product.UnitsPerPack);

    int stock = Math.Max(0, product.QuantityInStock);

    return new ProductDto
    {
        ProductId = product.ProductId,

        ProductCode = product.ProductCode ?? "",

        ProductName = product.ProductName,

        Barcode = product.Barcode,

        StockProductId = product.ProductId,

        StockQuantityInStock = stock,

        SellingPrice = product.SellingPrice,

        SellingPricePerPack = product.SellingPricePerPack,

        CostPrice = product.CostPrice,

        Profit = product.CostPrice.HasValue
            ? product.SellingPrice - product.CostPrice.Value
            : null,

        StockType = product.StockType,

        UnitsPerPack = unitsPerPack,

        QuantityInStock = stock,

        AvailableQuantity = stock,

        PacksInStock = product.StockType == "Pack"
            ? stock / unitsPerPack
            : 0,

        LooseUnitsInStock = product.StockType == "Pack"
            ? stock % unitsPerPack
            : stock,

        IsActive = product.IsActive,

        ImageUrl = product.ImageUrl
    };
}

}