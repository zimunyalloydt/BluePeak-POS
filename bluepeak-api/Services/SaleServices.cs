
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
            throw new ArgumentException(
                "ClientSaleId is required.");
        }

        string clientSaleId = dto.ClientSaleId.Trim();

        if (dto.Items == null || dto.Items.Count == 0)
        {
            throw new ArgumentException(
                "A sale must contain at least one item.");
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

            // Transaction must be created inside the execution
            // strategy because MySQL retry is enabled.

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
                    SaleDate = DateTime.UtcNow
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

                    // Read product without tracking.
                    // Stock will be changed directly in the database.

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

                    int stockQuantity;
                    int unitsPerPackAtSale;
                    decimal unitPrice;

                    // ==========================================
                    // 7. CALCULATE SALE SNAPSHOT
                    // ==========================================

                    if (dto.IsOfflineSync)
                    {
                        // OFFLINE SALE:
                        // Preserve the original historical values.

                        if (!item.UnitsPerPackAtSale.HasValue ||
                            !item.StockQuantity.HasValue ||
                            !item.UnitPriceAtSale.HasValue)
                        {
                            throw new ArgumentException(
                                $"Offline sale item for {product.ProductName} " +
                                "is missing historical sale information.");
                        }

                        unitsPerPackAtSale =
                            item.UnitsPerPackAtSale.Value;

                        stockQuantity =
                            item.StockQuantity.Value;

                        unitPrice =
                            item.UnitPriceAtSale.Value;

                        if (unitPrice < 0)
                        {
                            throw new ArgumentException(
                                "Historical sale prices cannot be negative.");
                        }

                        if (stockQuantity <= 0)
                        {
                            throw new ArgumentException(
                                "Historical stock quantities must be greater than zero.");
                        }

                        if (saleUnitType == "Pack")
                        {
                            if (unitsPerPackAtSale <= 0)
                            {
                                throw new ArgumentException(
                                    "Historical pack size must be greater than zero.");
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
                            if (unitsPerPackAtSale != 1 ||
                                stockQuantity != item.Quantity)
                            {
                                throw new ArgumentException(
                                    $"Invalid historical single-unit quantity for " +
                                    $"{product.ProductName}.");
                            }
                        }
                    }
                    else
                    {
                        // ONLINE SALE:
                        // Current server configuration is authoritative.

                        if (saleUnitType == "Pack")
                        {
                            if (product.StockType != "Pack")
                            {
                                throw new InvalidOperationException(
                                    $"{product.ProductName} is not configured for pack sales.");
                            }

                            if (product.UnitsPerPack <= 0)
                            {
                                throw new InvalidOperationException(
                                    $"{product.ProductName} has an invalid pack configuration.");
                            }

                            if (!product.SellingPricePerPack.HasValue ||
                                product.SellingPricePerPack.Value <= 0)
                            {
                                throw new InvalidOperationException(
                                    $"{product.ProductName} has an invalid pack selling price.");
                            }

                            stockQuantity = checked(
                                item.Quantity * product.UnitsPerPack);

                            unitsPerPackAtSale =
                                product.UnitsPerPack;

                            unitPrice =
                                product.SellingPricePerPack.Value;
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

                    // IMPORTANT:
                    // No tracked Product entity is modified here.
                    //
                    // ExecuteUpdateAsync performs the stock deduction
                    // directly inside the database.
                    //
                    // This prevents two concurrent cashiers from
                    // overselling the same inventory.

                    var stockQuery = _context.Products
                        .Where(p =>
                            p.ProductId == product.ProductId &&
                            p.OrganisationId == organisationId);

                    if (!dto.IsOfflineSync)
                    {
                        // Online sales must have sufficient stock.
                        // The condition is evaluated atomically by SQL.

                        stockQuery = stockQuery.Where(p =>
                            p.IsActive &&
                            p.QuantityInStock >= stockQuantity);
                    }

                    int affectedRows = await stockQuery
                        .ExecuteUpdateAsync(setters =>
                            setters.SetProperty(
                                p => p.QuantityInStock,
                                p => p.QuantityInStock - stockQuantity));

                    if (affectedRows != 1)
                    {
                        var currentProduct = await _context.Products
                            .AsNoTracking()
                            .Where(p =>
                                p.ProductId == product.ProductId &&
                                p.OrganisationId == organisationId)
                            .Select(p => new
                            {
                                p.QuantityInStock,
                                p.IsActive
                            })
                            .FirstOrDefaultAsync();

                        if (currentProduct == null ||
                            (!dto.IsOfflineSync && !currentProduct.IsActive))
                        {
                            throw new InvalidOperationException(
                                $"Product {product.ProductName} is no longer available.");
                        }

                        throw new InvalidOperationException(
                            $"Insufficient stock for {product.ProductName}. " +
                            $"Required: {stockQuantity} individual unit(s). " +
                            $"Available: {currentProduct.QuantityInStock}.");
                    }

                    // Read the actual stock remaining after the atomic update.

                    int stockAfter = await _context.Products
                        .AsNoTracking()
                        .Where(p =>
                            p.ProductId == product.ProductId &&
                            p.OrganisationId == organisationId)
                        .Select(p => p.QuantityInStock)
                        .SingleAsync();

                    int stockBefore = checked(
                        stockAfter + stockQuantity);

                    // ==========================================
                    // 9. RECORD STOCK MOVEMENT
                    // ==========================================

                    _context.StockMovements.Add(new StockMovement
                    {
                        OrganisationId = organisationId,

                        ProductId = product.ProductId,

                        QuantityChange = -stockQuantity,

                        StockBefore = stockBefore,

                        StockAfter = stockAfter,

                        MovementType = "Sale",

                        Reference = clientSaleId,

                        Notes = dto.IsOfflineSync
                            ? $"Offline sale synchronised: {item.Quantity} " +
                              $"{saleUnitType} of {product.ProductName}"
                            : $"Sale of {item.Quantity} {saleUnitType} " +
                              $"of {product.ProductName}",

                        PerformedByUserId = userId,

                        CreatedAt = DateTime.UtcNow
                    });

                    // ==========================================
                    // 10. CALCULATE SALE ITEM TOTAL
                    // ==========================================

                    decimal itemTotal = unitPrice * item.Quantity;

                    subtotal += itemTotal;

                    sale.Items.Add(new SaleItem
                    {
                        ProductId = product.ProductId,

                        Quantity = item.Quantity,

                        SaleUnitType = saleUnitType,

                        UnitsPerPackAtSale = unitsPerPackAtSale,

                        StockQuantity = stockQuantity,

                        UnitPrice = unitPrice,

                        Total = itemTotal
                    });
                }

                // ==========================================
                // 11. FINALISE SALE
                // ==========================================

                sale.Subtotal = subtotal;

                sale.Vat = 0m;

                sale.Total = subtotal;

                sale.ChangeGiven = sale.AmountPaid - sale.Total;

                // ==========================================
                // 12. SAVE EVERYTHING
                // ==========================================

                // Sale, sale items and stock movements are persisted
                // within the same database transaction.

                await _repository.AddSaleAsync(sale);

                await _repository.SaveChangesAsync();

                await transaction.CommitAsync();

                return sale.SaleId;
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync();

                _context.ChangeTracker.Clear();

                // Another request may have inserted the same sale
                // while this request was processing.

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

    public async Task<List<SaleHistoryDto>> GetMySalesAsync(
        int userId)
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

    public async Task<SaleReceiptDto?> GetReceiptAsync(
        int saleId)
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

            Cashier =
                sale.User?.FirstName +
                " " +
                sale.User?.LastName,

            CustomerName = sale.CustomerName,

            PaymentMethod = sale.PaymentMethod,

            Subtotal = sale.Subtotal,

            Vat = sale.Vat,

            Total = sale.Total,

            AmountPaid = sale.AmountPaid,

            ChangeGiven = sale.ChangeGiven,

            OrganisationName =
                sale.Organisation?.Name ?? string.Empty,

            OrganisationAddress =
                sale.Organisation?.Address,

            OrganisationPhoneNumber =
                sale.Organisation?.PhoneNumber,

            OrganisationEmail =
                sale.Organisation?.Email,

            OrganisationLogoUrl =
                sale.Organisation?.LogoUrl,

            Items = sale.Items.Select(i => new SaleReceiptItemDto
            {
                ProductName =
                    i.Product?.ProductName ?? string.Empty,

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
