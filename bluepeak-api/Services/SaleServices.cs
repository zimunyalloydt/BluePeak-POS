using bluepeak_api.Data;
using bluepeak_api.DTOs.Sales;
using bluepeak_api.Interfaces;
using bluepeak_api.Models;
using Microsoft.EntityFrameworkCore;

namespace bluepeak_api.Services;

public class SaleService : ISaleService
{
    private readonly AppDbContext _context;
    private readonly ISaleRepository _repository;
    private readonly IOrganisationContext _organisationContext;

    public SaleService(
        AppDbContext context,
        ISaleRepository repository,
        IOrganisationContext organisationContext)
    {
        _context = context;
        _repository = repository;
        _organisationContext = organisationContext;
    }

    public async Task<int> ProcessSaleAsync(
        CreateSaleDto dto,
        int userId)
    {
        int organisationId = _organisationContext.OrganisationId;

        // ==========================================
        // 1. VALIDATE CASHIER
        // ==========================================

        var user = await _context.Users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u =>
                u.UserId == userId &&
                u.OrganisationId == organisationId &&
                u.IsActive);

        if (user == null)
        {
            throw new UnauthorizedAccessException(
                "Your account is inactive or does not belong to this organisation.");
        }

        bool isAdmin = user.Role?.RoleName == "Admin";

        if (!isAdmin)
        {
            bool hasPermission = await _context.UserPermissions
                .Include(up => up.Permission)
                .AnyAsync(up =>
                    up.UserId == userId &&
                    up.Permission.Name == "Sell Products");

            if (!hasPermission)
            {
                throw new UnauthorizedAccessException(
                    "You do not have permission to sell products.");
            }
        }

        // ==========================================
        // 2. VALIDATE REQUEST
        // ==========================================

        if (string.IsNullOrWhiteSpace(dto.ClientSaleId))
        {
            throw new ArgumentException("ClientSaleId is required.");
        }

        string clientSaleId = dto.ClientSaleId.Trim();

        if (dto.Items == null || dto.Items.Count == 0)
        {
            throw new ArgumentException(
                "A sale must contain at least one item.");
        }

        if (dto.AmountPaid < 0)
        {
            throw new ArgumentException(
                "AmountPaid cannot be negative.");
        }

        // ==========================================
        // 3. EXECUTION STRATEGY
        // ==========================================

        var strategy = _context.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync(async () =>
        {
            _context.ChangeTracker.Clear();

            // ==========================================
            // 4. IDEMPOTENCY CHECK
            // ==========================================

            var existingSale = await _context.Sales
                .AsNoTracking()
                .FirstOrDefaultAsync(s =>
                    s.OrganisationId == organisationId &&
                    s.ClientSaleId == clientSaleId);

            if (existingSale != null)
            {
                return existingSale.SaleId;
            }

            await using var transaction =
                await _context.Database.BeginTransactionAsync();

            try
            {
                decimal subtotal = 0m;

                string receiptToken =
                    string.IsNullOrWhiteSpace(dto.ReceiptToken)
                        ? Guid.NewGuid().ToString("N")
                        : dto.ReceiptToken.Trim();

                var sale = new Sale
                {
                    ClientSaleId = clientSaleId,
                    ReceiptToken = receiptToken,
                    OrganisationId = organisationId,
                    UserId = userId,
                    CustomerName = dto.CustomerName,
                    PaymentMethod = dto.PaymentMethod,
                    AmountPaid = dto.AmountPaid,
                    SaleDate = DateTime.UtcNow,
                    Items = new List<SaleItem>()
                };

                // ==========================================
// 5. PROCESS OFFLINE STOCK CONVERSIONS
// ==========================================
if (dto.StockConversions.Count > 0)
{
    foreach (var conversionDto in dto.StockConversions)
    {
        if (conversionDto.ParentQuantity <= 0 ||
            conversionDto.UnitsPerPack <= 0 ||
            conversionDto.UnitsPerParent <= 0 ||
            conversionDto.ChildQuantity <= 0)
        {
            throw new ArgumentException(
                "Offline stock conversion contains invalid quantities.");
        }

        int expectedChildQuantity = checked(
            conversionDto.ParentQuantity *
            conversionDto.UnitsPerParent);

        if (conversionDto.ChildQuantity != expectedChildQuantity)
        {
            throw new ArgumentException(
                "Offline stock conversion quantity does not match its conversion ratio.");
        }

        var parent = await _context.Products
            .FirstOrDefaultAsync(p =>
                p.ProductId == conversionDto.ParentProductId &&
                p.OrganisationId == organisationId);

        if (parent == null)
        {
            throw new InvalidOperationException(
                $"Conversion parent product {conversionDto.ParentProductId} was not found.");
        }

        // Find the child associated with this parent.
        var relationship = await _context.ProductRelationships
            .FirstOrDefaultAsync(r =>
                r.OrganisationId == organisationId &&
                r.ParentProductId == conversionDto.ParentProductId &&
                r.ChildProductId == conversionDto.ChildProductId &&
                r.UnitsPerParent == conversionDto.UnitsPerParent);

        if (relationship == null)
        {
            throw new InvalidOperationException(
                "The stock conversion relationship could not be verified.");
        }

        var child = await _context.Products
            .FirstOrDefaultAsync(p =>
                p.ProductId == relationship.ChildProductId &&
                p.OrganisationId == organisationId);

        if (child == null)
        {
            throw new InvalidOperationException(
                "The conversion child product was not found.");
        }

        int parentDeduction = checked(
            conversionDto.ParentQuantity *
            conversionDto.UnitsPerPack);

        int parentBefore = parent.QuantityInStock;

        if (parentBefore < parentDeduction)
        {
            throw new InvalidOperationException(
                $"Insufficient parent stock for {parent.ProductName}. " +
                $"Required: {parentDeduction}. Available: {parentBefore}.");
        }

        int childBefore = child.QuantityInStock;

        // Deduct parent stock atomically.
        int parentUpdated = await _context.Products
            .Where(p =>
                p.ProductId == parent.ProductId &&
                p.OrganisationId == organisationId &&
                p.QuantityInStock >= parentDeduction)
            .ExecuteUpdateAsync(setters =>
                setters.SetProperty(
                    p => p.QuantityInStock,
                    p => p.QuantityInStock - parentDeduction));

        if (parentUpdated != 1)
        {
            throw new InvalidOperationException(
                $"Parent stock changed during conversion: {parent.ProductName}.");
        }

        // Add converted stock to child.
        int childUpdated = await _context.Products
            .Where(p =>
                p.ProductId == child.ProductId &&
                p.OrganisationId == organisationId)
            .ExecuteUpdateAsync(setters =>
                setters.SetProperty(
                    p => p.QuantityInStock,
                    p => p.QuantityInStock + conversionDto.ChildQuantity));

        if (childUpdated != 1)
        {
            throw new InvalidOperationException(
                "Unable to add converted stock to child product.");
        }

        var conversion = new StockConversion
        {
            OrganisationId = organisationId,
            ConversionType = "Break",
            ParentProductId = parent.ProductId,
            ChildProductId = child.ProductId,
            ParentQuantity = conversionDto.ParentQuantity,
            UnitsPerParent = conversionDto.UnitsPerParent,
            ChildQuantity = conversionDto.ChildQuantity,
            PerformedByUserId = userId,
            Notes = $"Offline conversion for sale {clientSaleId}.",
            CreatedAt = DateTime.UtcNow
        };

        _context.StockConversions.Add(conversion);

        _context.StockMovements.Add(new StockMovement
        {
            OrganisationId = organisationId,
            ProductId = parent.ProductId,
            QuantityChange = -parentDeduction,
            StockBefore = parentBefore,
            StockAfter = parentBefore - parentDeduction,
            MovementType = "Conversion",
            StockConversion = conversion,
            Reference = clientSaleId,
            Notes = "Parent stock converted during offline sale synchronisation.",
            PerformedByUserId = userId,
            CreatedAt = DateTime.UtcNow
        });

        _context.StockMovements.Add(new StockMovement
        {
            OrganisationId = organisationId,
            ProductId = child.ProductId,
            QuantityChange = conversionDto.ChildQuantity,
            StockBefore = childBefore,
            StockAfter = checked(childBefore + conversionDto.ChildQuantity),
            MovementType = "Conversion",
            StockConversion = conversion,
            Reference = clientSaleId,
            Notes = "Child stock received during offline sale synchronisation.",
            PerformedByUserId = userId,
            CreatedAt = DateTime.UtcNow
        });
    }
}

                // ==========================================
                // 5. PROCESS EACH SALE ITEM
                // ==========================================

                foreach (var item in dto.Items)
                {
                    if (item.Quantity <= 0)
                    {
                        throw new ArgumentException(
                            "Sale quantities must be greater than zero.");
                    }

                    var product = await _context.Products
                        .AsNoTracking()
                        .FirstOrDefaultAsync(p =>
                            p.ProductId == item.ProductId &&
                            p.OrganisationId == organisationId &&
                            (dto.IsOfflineSync || p.IsActive));

                    if (product == null)
                    {
                        throw new InvalidOperationException(
                            $"Product {item.ProductId} was not found " +
                            "or does not belong to your organisation.");
                    }

                    // ==========================================
                    // 6. NORMALISE SALE UNIT
                    // ==========================================

                    string? saleUnitType = item.SaleUnitType?.Trim();

                    if (string.Equals(
                        saleUnitType,
                        "Pack",
                        StringComparison.OrdinalIgnoreCase))
                    {
                        saleUnitType = "Pack";
                    }
                    else if (string.Equals(
                        saleUnitType,
                        "SingleUnit",
                        StringComparison.OrdinalIgnoreCase))
                    {
                        saleUnitType = "SingleUnit";
                    }
                    else
                    {
                        throw new ArgumentException(
                            "SaleUnitType must be SingleUnit or Pack.");
                    }

       // ==========================================
// 7. RESOLVE INDEPENDENT STOCK SOURCE
// ==========================================

int stockProductId;
int stockQuantity;
int unitsPerPackAtSale;
decimal unitPrice;

// New online sales always deduct stock from
// the selected product itself.
stockProductId = product.ProductId;

if (saleUnitType == "Pack")
{
    if (product.StockType != "Pack" || product.UnitsPerPack <= 0)
    {
        throw new InvalidOperationException(
            $"{product.ProductName} is not configured as a valid pack.");
    }

    if (dto.IsOfflineSync)
    {
        // Preserve the historical offline transaction snapshot.
        if (!item.UnitsPerPackAtSale.HasValue ||
            !item.StockQuantity.HasValue ||
            !item.StockProductIdAtSale.HasValue ||
            !item.UnitPriceAtSale.HasValue)
        {
            throw new ArgumentException(
                $"Offline sale item for {product.ProductName} is missing historical information.");
        }

        stockProductId = item.StockProductIdAtSale.Value;
        unitsPerPackAtSale = item.UnitsPerPackAtSale.Value;
        stockQuantity = item.StockQuantity.Value;
        unitPrice = item.UnitPriceAtSale.Value;

        if (unitsPerPackAtSale <= 0 ||
            stockQuantity != checked(item.Quantity * unitsPerPackAtSale) ||
            unitPrice < 0)
        {
            throw new ArgumentException(
                "Historical pack sale information is invalid.");
        }
    }
    else
    {
        // Inventory is stored in individual units.
// Selling complete packs deducts their underlying units.
unitsPerPackAtSale = product.UnitsPerPack;

stockQuantity = checked(
    item.Quantity * product.UnitsPerPack);

        if (!product.SellingPricePerPack.HasValue ||
            product.SellingPricePerPack.Value <= 0)
        {
            throw new InvalidOperationException(
                $"{product.ProductName} has an invalid pack selling price.");
        }

        unitPrice = product.SellingPricePerPack.Value;
    }
}
else
{
    unitsPerPackAtSale = 1;
    stockQuantity = item.Quantity;

    if (dto.IsOfflineSync)
    {
        // Older offline records may not contain a stock owner
        // or stock quantity. Preserve the recorded values when
        // available, otherwise use the historical single-unit
        // defaults.
        if (!item.UnitPriceAtSale.HasValue)
        {
            throw new ArgumentException(
                $"Offline sale item for {product.ProductName} is missing historical pricing.");
        }

        stockProductId =
            item.StockProductIdAtSale ?? product.ProductId;

        stockQuantity =
            item.StockQuantity ?? item.Quantity;

        unitsPerPackAtSale =
            item.UnitsPerPackAtSale ?? 1;

        unitPrice = item.UnitPriceAtSale.Value;

        if (stockQuantity <= 0 ||
            unitsPerPackAtSale <= 0 ||
            unitPrice < 0)
        {
            throw new ArgumentException(
                "Historical single-unit sale information is invalid.");
        }
    }
    else
    {
        unitPrice = product.SellingPrice;
    }
}

// ==========================================
// 7B. VALIDATE STOCK PRODUCT
// ==========================================

// Offline transactions may reference a product that was
// subsequently deactivated. Do not reject historical sales
// solely because of its current active status.
// ==========================================
// 7B. VALIDATE STOCK PRODUCT
// ==========================================

var stockOwner = await _context.Products
    .AsNoTracking()
    .FirstOrDefaultAsync(p =>
        p.ProductId == stockProductId &&
        p.OrganisationId == organisationId &&
        (dto.IsOfflineSync || p.IsActive));

if (stockOwner == null)
{
    throw new InvalidOperationException(
        "The stock product could not be found in your organisation.");
}

// ==========================================
// 7C. AUTOMATIC MULTI-PARENT REPLENISHMENT
// ==========================================

if (!dto.IsOfflineSync &&
    dto.StockConversions.Count == 0)
{
    await ReplenishChildStockFromParentsAsync(
        product.ProductId,
        stockQuantity,
        organisationId,
        userId,
        clientSaleId);
}
    

                  var stockQuery = _context.Products
    .Where(p =>
        p.ProductId == stockProductId &&
        p.OrganisationId == organisationId &&
        (dto.IsOfflineSync || p.IsActive) &&
        p.QuantityInStock >= stockQuantity);

                    int affectedRows = await stockQuery.ExecuteUpdateAsync(setters =>
                        setters.SetProperty(
                            p => p.QuantityInStock,
                            p => p.QuantityInStock - stockQuantity));

                    if (affectedRows != 1)
                    {
                        var availableStock = await _context.Products
                            .AsNoTracking()
                            .Where(p =>
                                p.ProductId == stockProductId &&
                                p.OrganisationId == organisationId)
                            .Select(p => p.QuantityInStock)
                            .FirstOrDefaultAsync();

                        throw new InvalidOperationException(
                            $"Insufficient stock for {product.ProductName}. " +
                            $"Required: {stockQuantity}. Available: {availableStock}.");
                    }

                  // ==========================================


                    // ==========================================
                    // 9. RECORD STOCK MOVEMENT
                    // ==========================================

                    int stockAfter = await _context.Products
                        .AsNoTracking()
                        .Where(p =>
                            p.ProductId == stockProductId &&
                            p.OrganisationId == organisationId)
                        .Select(p => p.QuantityInStock)
                        .SingleAsync();

                    int stockBefore = checked(stockAfter + stockQuantity);

                    _context.StockMovements.Add(new StockMovement
                    {
                        OrganisationId = organisationId,
                        ProductId = stockProductId,
                        QuantityChange = -stockQuantity,
                        StockBefore = stockBefore,
                        StockAfter = stockAfter,
                        MovementType = "Sale",
                        Reference = clientSaleId,
                        Notes = $"Sale of {item.Quantity} {saleUnitType} " +
                                $"of {product.ProductName}",
                        PerformedByUserId = userId,
                        CreatedAt = DateTime.UtcNow
                    });

                    // ==========================================
                    // 10. BUILD SALE ITEM + ACCUMULATE SUBTOTAL
                    // ==========================================

                    decimal lineTotal = unitPrice * item.Quantity;

                    subtotal += lineTotal;

                    sale.Items.Add(new SaleItem
                    {
                        ProductId = product.ProductId,
                        Quantity = item.Quantity,
                        ProductNameAtSale = product.ProductName,
                        SaleUnitType = saleUnitType,
                        UnitsPerPackAtSale = unitsPerPackAtSale,
                        StockQuantity = stockQuantity,
                        UnitPrice = unitPrice,
                        Total = lineTotal
                    });
                }

                // ==========================================
                // 11. FINALISE SALE
                // ==========================================

                if (dto.AmountPaid < subtotal)
                {
                    throw new InvalidOperationException(
                        $"AmountPaid ({dto.AmountPaid:F2}) is less than the sale total " +
                        $"({subtotal:F2}).");
                }

                sale.Subtotal = subtotal;
                sale.Vat = 0m;
                sale.Total = subtotal;
                sale.ChangeGiven = sale.AmountPaid - sale.Total;

                // ==========================================
                // 12. SAVE EVERYTHING
                // ==========================================

                await _repository.AddSaleAsync(sale);
                await _repository.SaveChangesAsync();
                await transaction.CommitAsync();

                return sale.SaleId;
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync();
                _context.ChangeTracker.Clear();

                var duplicateSale = await _context.Sales
                    .AsNoTracking()
                    .FirstOrDefaultAsync(s =>
                        s.OrganisationId == organisationId &&
                        s.ClientSaleId == clientSaleId);

                if (duplicateSale != null)
                {
                    return duplicateSale.SaleId;
                }

                throw;
            }
            catch
            {
                await transaction.RollbackAsync();
                _context.ChangeTracker.Clear();
                throw;
            }
        });
    }

    public async Task<List<SaleHistoryDto>> GetMySalesAsync(int userId)
    {
        int organisationId = _organisationContext.OrganisationId;

        return await _context.Sales
            .Where(s =>
                s.OrganisationId == organisationId &&
                s.UserId == userId)
            .OrderByDescending(s => s.SaleDate)
            .Select(s => new SaleHistoryDto
            {
                SaleId = s.SaleId,
                SaleDate = s.SaleDate,
                PaymentMethod = s.PaymentMethod,
                Total = s.Total,
                ItemCount = s.Items.Count,
                Status = "Completed"
            })
            .ToListAsync();
    }

    public async Task<SaleReceiptDto?> GetReceiptAsync(int saleId)
    {
        int organisationId = _organisationContext.OrganisationId;

        var sale = await _context.Sales
            .Include(s => s.User)
            .Include(s => s.Organisation)
            .Include(s => s.Items)
                .ThenInclude(i => i.Product)
            .FirstOrDefaultAsync(s =>
                s.SaleId == saleId &&
                s.OrganisationId == organisationId);

        if (sale == null)
        {
            return null;
        }

        return new SaleReceiptDto
        {
            SaleId = sale.SaleId,
            SaleDate = sale.SaleDate,
            ReceiptToken = sale.ReceiptToken,
            Cashier = sale.User?.FirstName + " " + sale.User?.LastName,
            CustomerName = sale.CustomerName,
            PaymentMethod = sale.PaymentMethod,
            Subtotal = sale.Subtotal,
            Vat = sale.Vat,
            Total = sale.Total,
            AmountPaid = sale.AmountPaid,
            ChangeGiven = sale.ChangeGiven,
            OrganisationName = sale.Organisation?.Name ?? string.Empty,
            OrganisationAddress = sale.Organisation?.Address,
            OrganisationPhoneNumber = sale.Organisation?.PhoneNumber,
            OrganisationEmail = sale.Organisation?.Email,
            OrganisationLogoUrl = sale.Organisation?.LogoUrl,
            Items = sale.Items.Select(i => new SaleReceiptItemDto
            {
                ProductName = i.ProductNameAtSale,
                Quantity = i.Quantity,
                SaleUnitType = i.SaleUnitType,
                UnitsPerPackAtSale = i.UnitsPerPackAtSale,
                StockQuantity = i.StockQuantity,
                UnitPrice = i.UnitPrice,
                Total = i.Total
            }).ToList()
        };
    }

  private async Task ReplenishChildStockFromParentsAsync(
    int childProductId,
    int requiredQuantity,
    int organisationId,
    int userId,
    string clientSaleId)
{
    if (requiredQuantity <= 0)
        return;

    // Child stock is always stored in individual units.
    int childStock = await _context.Products
        .Where(p =>
            p.ProductId == childProductId &&
            p.OrganisationId == organisationId &&
            p.IsActive)
        .Select(p => p.QuantityInStock)
        .SingleAsync();

    int shortage = Math.Max(0, requiredQuantity - childStock);

    if (shortage == 0)
        return;

    // Retrieve all active parent relationships.
    var parents = await (
        from relationship in _context.ProductRelationships
        join parent in _context.Products
            on relationship.ParentProductId equals parent.ProductId
        where relationship.OrganisationId == organisationId
            && relationship.ChildProductId == childProductId
            && relationship.IsActive
            && parent.OrganisationId == organisationId
            && parent.IsActive
            && relationship.UnitsPerParent > 0
            && parent.QuantityInStock > 0
        select new
        {
            ParentProductId = parent.ProductId,
            ParentProductName = parent.ProductName,
            ParentStock = parent.QuantityInStock,
            ParentStockType = parent.StockType,
            ParentUnitsPerPack = parent.UnitsPerPack,
            UnitsPerParent = relationship.UnitsPerParent
        })
        .ToListAsync();

    // Calculate available complete parent SKUs.
    var availableParents = parents.Select(p =>
    {
        int unitsPerParentSku = p.ParentStockType == "Pack"
            ? p.ParentUnitsPerPack
            : 1;

        if (unitsPerParentSku <= 0)
        {
            throw new InvalidOperationException(
                $"Invalid packaging configuration for {p.ParentProductName}.");
        }

        int availableParentQuantity =
            p.ParentStock / unitsPerParentSku;

        return new
        {
            p.ParentProductId,
            p.ParentProductName,
            p.ParentStock,
            p.UnitsPerParent,
            UnitsPerParentSku = unitsPerParentSku,
            AvailableParentQuantity = availableParentQuantity
        };
    })
    .Where(p => p.AvailableParentQuantity > 0)
    // Prioritise the parent capable of producing
    // the greatest number of child units.
    .OrderByDescending(p =>
        (long)p.AvailableParentQuantity * p.UnitsPerParent)
    .ThenBy(p => p.ParentProductId)
    .ToList();

    foreach (var parentInfo in availableParents)
    {
        if (shortage <= 0)
            break;

        int ratio = parentInfo.UnitsPerParent;

        // Number of complete parent SKUs required.
        long requiredParents =
            ((long)shortage + ratio - 1) / ratio;

        int parentQuantity = (int)Math.Min(
            requiredParents,
            parentInfo.AvailableParentQuantity);

        if (parentQuantity <= 0)
            continue;

        // Actual stock is stored in individual units.
        int parentStockDeduction = checked(
            parentQuantity * parentInfo.UnitsPerParentSku);

        int childQuantity = checked(
            parentQuantity * ratio);

        int parentBefore = parentInfo.ParentStock;
        int childBefore = childStock;

        int parentAfter = checked(
            parentBefore - parentStockDeduction);

        int childAfter = checked(
            childBefore + childQuantity);

        // Deduct actual individual units from parent.
        int parentUpdated = await _context.Products
            .Where(p =>
                p.ProductId == parentInfo.ParentProductId &&
                p.OrganisationId == organisationId &&
                p.IsActive &&
                p.QuantityInStock >= parentStockDeduction)
            .ExecuteUpdateAsync(setters =>
                setters.SetProperty(
                    p => p.QuantityInStock,
                    p => p.QuantityInStock - parentStockDeduction));

        if (parentUpdated != 1)
        {
            throw new InvalidOperationException(
                $"Unable to convert stock from {parentInfo.ParentProductName}. " +
                "Its inventory changed during the transaction.");
        }

        // Add converted individual units to child.
        int childUpdated = await _context.Products
            .Where(p =>
                p.ProductId == childProductId &&
                p.OrganisationId == organisationId &&
                p.IsActive)
            .ExecuteUpdateAsync(setters =>
                setters.SetProperty(
                    p => p.QuantityInStock,
                    p => p.QuantityInStock + childQuantity));

        if (childUpdated != 1)
        {
            throw new InvalidOperationException(
                "Unable to add converted stock to the child product.");
        }

        // Record conversion.
        var conversion = new StockConversion
        {
            OrganisationId = organisationId,
            ConversionType = "Break",

            ParentProductId = parentInfo.ParentProductId,
            ChildProductId = childProductId,

            // Number of complete parent SKUs.
            ParentQuantity = parentQuantity,

            UnitsPerParent = ratio,
            ChildQuantity = childQuantity,

            PerformedByUserId = userId,

            Notes = $"Automatic stock replenishment for sale {clientSaleId}.",

            CreatedAt = DateTime.UtcNow
        };

        await _context.StockConversions.AddAsync(conversion);
        await _context.SaveChangesAsync();

        // Parent movement records actual individual units deducted.
        var parentMovement = new StockMovement
        {
            OrganisationId = organisationId,
            ProductId = parentInfo.ParentProductId,

            QuantityChange = -parentStockDeduction,

            StockBefore = parentBefore,
            StockAfter = parentAfter,

            MovementType = "ConversionBreak",

            StockConversionId = conversion.StockConversionId,

            Reference = clientSaleId,

            Notes =
                $"Automatic replenishment: {parentStockDeduction} " +
                $"individual units from {parentInfo.ParentProductName}.",

            PerformedByUserId = userId,
            CreatedAt = DateTime.UtcNow
        };

        // Child movement records individual units received.
        var childMovement = new StockMovement
        {
            OrganisationId = organisationId,
            ProductId = childProductId,

            QuantityChange = childQuantity,

            StockBefore = childBefore,
            StockAfter = childAfter,

            MovementType = "ConversionBreak",

            StockConversionId = conversion.StockConversionId,

            Reference = clientSaleId,

            Notes = $"Stock received from {parentInfo.ParentProductName}",

            PerformedByUserId = userId,
            CreatedAt = DateTime.UtcNow
        };

        await _context.StockMovements.AddRangeAsync(
            parentMovement,
            childMovement);

        await _context.SaveChangesAsync();

        childStock = childAfter;

        shortage = Math.Max(
            0,
            requiredQuantity - childStock);
    }

    if (shortage > 0)
    {
        throw new InvalidOperationException(
            $"Insufficient stock for child product. " +
            $"Additional required: {shortage}. " +
            "Available parent inventory could not cover the sale.");
    }
}
}