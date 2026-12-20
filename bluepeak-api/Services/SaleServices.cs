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
                    // 7. RESOLVE STOCK SOURCE + PRICE + STOCK QTY
                    // ==========================================
                    //
                    // Design: a Pack sale is fulfilled from the CHILD
                    // product's stock (the individual units). The
                    // relationship defines how many child units one
                    // pack consumes. The parent product's own
                    // QuantityInStock is NOT decremented for pack
                    // sales — the child is the tracked unit.
                    //
                    // This matches the ProductRelationships model and
                    // the break/build conversion flow used elsewhere.

                    int stockProductId;
                    int stockQuantity;
                    int unitsPerPackAtSale;
                    decimal unitPrice;

                    if (saleUnitType == "Pack")
                    {
                        var relationship = await _context.ProductRelationships
                            .AsNoTracking()
                            .FirstOrDefaultAsync(r =>
                                r.ParentProductId == product.ProductId &&
                                r.OrganisationId == organisationId &&
                                (dto.IsOfflineSync || r.IsActive));

                        if (relationship == null)
                        {
                            throw new InvalidOperationException(
                                $"{product.ProductName} has no active child product relationship.");
                        }

                        stockProductId = relationship.ChildProductId;

                        var childProduct = await _context.Products
                            .AsNoTracking()
                            .FirstOrDefaultAsync(p =>
                                p.ProductId == stockProductId &&
                                p.OrganisationId == organisationId &&
                                (dto.IsOfflineSync || p.IsActive));

                        if (childProduct == null)
                        {
                            throw new InvalidOperationException(
                                "The child product associated with this pack could not be found.");
                        }

                        if (dto.IsOfflineSync)
                        {
                            // Preserve historical snapshot values.
                            if (!item.UnitsPerPackAtSale.HasValue ||
                                !item.StockQuantity.HasValue ||
                                !item.StockProductIdAtSale.HasValue ||
                                !item.UnitPriceAtSale.HasValue)
                            {
                                throw new ArgumentException(
                                    $"Offline sale item for {product.ProductName} " +
                                    "is missing historical sale information.");
                            }

                            unitsPerPackAtSale = item.UnitsPerPackAtSale.Value;

                            stockQuantity = item.StockQuantity.Value;

                            unitPrice = item.UnitPriceAtSale.Value;

                            if (unitsPerPackAtSale <= 0)
                            {
                                throw new ArgumentException(
                                    "Historical pack size must be greater than zero.");
                            }

                            if (unitPrice < 0)
                            {
                                throw new ArgumentException(
                                    "Historical sale prices cannot be negative.");
                            }

                            int expectedStockQuantity = checked(
                                item.Quantity * unitsPerPackAtSale);

                            if (stockQuantity != expectedStockQuantity)
                            {
                                throw new ArgumentException(
                                    $"Invalid historical pack quantity for " +
                                    $"{product.ProductName}.");
                            }
                        }
                        else
                        {
                            // ONLINE: current relationship is authoritative.
                            stockProductId = relationship.ChildProductId;
                            unitsPerPackAtSale = relationship.UnitsPerParent;

                            stockQuantity = checked(
                                item.Quantity * relationship.UnitsPerParent);

                            // Pack price lives on the parent.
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
                        // SingleUnit sale: deduct from the product itself.
                        stockProductId = product.ProductId;

                        if (dto.IsOfflineSync)
                        {
                            if (!item.UnitPriceAtSale.HasValue)
                            {
                                throw new ArgumentException(
                                    $"Offline sale item for {product.ProductName} " +
                                    "is missing historical sale information.");
                            }

                            stockQuantity = item.Quantity;
                            unitsPerPackAtSale = 1;
                            unitPrice = item.UnitPriceAtSale.Value;

                            if (unitPrice < 0)
                            {
                                throw new ArgumentException(
                                    "Historical sale prices cannot be negative.");
                            }
                        }
                        else
                        {
                            stockQuantity = item.Quantity;
                            unitsPerPackAtSale = 1;
                            unitPrice = product.SellingPrice;
                        }
                    }

                    // ==========================================
                    // 8. ATOMIC STOCK DEDUCTION
                    // ==========================================

                    var stockQuery = _context.Products
                        .Where(p =>
                            p.ProductId == stockProductId &&
                            p.OrganisationId == organisationId);

                    if (!dto.IsOfflineSync)
                    {
                        stockQuery = stockQuery.Where(p =>
                            p.IsActive &&
                            p.QuantityInStock >= stockQuantity);
                    }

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

                    // The line total is charged at the price the
                    // customer actually pays per sold unit:
                    //  - Pack       -> SellingPricePerPack (or snapshot)
                    //  - SingleUnit -> SellingPrice     (or snapshot)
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
}