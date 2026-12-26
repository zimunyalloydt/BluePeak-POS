using bluepeak_api.Data;
using bluepeak_api.DTOs.Admin;
using bluepeak_api.Interfaces;
using bluepeak_api.Models;
using Microsoft.EntityFrameworkCore;

namespace bluepeak_api.Repositories;

public class AdminRepository : IAdminRepository
{
    private readonly AppDbContext _context;
    private readonly IOrganisationContext _organisationContext;
    private readonly IPasswordService _passwordService;

    public AdminRepository(
        AppDbContext context,
        IOrganisationContext organisationContext,
        IPasswordService passwordService)
    {
        _context = context;
        _organisationContext = organisationContext;
        _passwordService = passwordService;
    }

    private int CurrentOrganisationId =>
        _organisationContext.OrganisationId;

    private async Task<User> GetOrganisationUserAsync(int userId)
    {
        var user = await _context.Users
            .FirstOrDefaultAsync(u =>
                u.UserId == userId &&
                u.OrganisationId == CurrentOrganisationId);

        if (user == null)
        {
            throw new KeyNotFoundException(
                "User not found in your organisation.");
        }

        return user;
    }


public async Task<ProductSalesAnalyticsDto> GetProductSalesAnalyticsAsync(
    DateTime fromDate,
    DateTime toDate)
{
    var organisationId = CurrentOrganisationId;

    // Convert Zimbabwe calendar dates into UTC boundaries.
    var harareTimeZone =
        TimeZoneInfo.FindSystemTimeZoneById("Africa/Harare");

    var localStart = DateTime.SpecifyKind(
        fromDate.Date,
        DateTimeKind.Unspecified);

    var localEnd = DateTime.SpecifyKind(
        toDate.Date.AddDays(1),
        DateTimeKind.Unspecified);

    var utcStart = TimeZoneInfo.ConvertTimeToUtc(
        localStart,
        harareTimeZone);

    var utcEnd = TimeZoneInfo.ConvertTimeToUtc(
        localEnd,
        harareTimeZone);

    // Load active products belonging to this organisation.
    var products = await _context.Products
        .Where(p =>
            p.OrganisationId == organisationId &&
            p.IsActive)
        .Select(p => new
        {
            p.ProductId,
            p.ProductCode,
            p.ProductName
        })
        .ToListAsync();

    // Load sale items within the selected period.
    var saleItems = await _context.SaleItems
        .Where(i =>
            i.Sale != null &&
            i.Sale.OrganisationId == organisationId &&
            i.Sale.SaleDate >= utcStart &&
            i.Sale.SaleDate < utcEnd)
        .Select(i => new
        {
            i.SaleItemId,
            i.SaleId,
            i.ProductId,
            i.ProductNameAtSale,
            i.Quantity,
            i.SaleUnitType,
            i.StockQuantity,
            i.UnitsPerPackAtSale,
            i.Total,
            SaleDate = i.Sale!.SaleDate
        })
        .ToListAsync();

    // Load only refunds belonging to completed refund requests.
    var refundItems = await _context.RefundItems
        .Where(r =>
            r.Refund != null &&
            r.Refund.RefundRequest != null &&
            r.Refund.RefundRequest.Status == "Completed" &&
            r.Refund.Sale != null &&
            r.Refund.Sale.OrganisationId == organisationId &&
            r.Refund.Sale.SaleDate >= utcStart &&
            r.Refund.Sale.SaleDate < utcEnd)
        .Select(r => new
        {
            r.SaleItemId,
            r.ProductId,
            r.Quantity,
            r.SaleUnitType,
            r.StockQuantity,
            r.UnitsPerPackAtSale,
            r.Total,
            SaleId = r.Refund!.SaleId,
            SaleDate = r.Refund.Sale!.SaleDate
        })
        .ToListAsync();

    var results = new List<ProductSalesPerformanceDto>();

    foreach (var product in products)
    {
        var productSales = saleItems
            .Where(i => i.ProductId == product.ProductId)
            .ToList();

        var productRefunds = refundItems
            .Where(r => r.ProductId == product.ProductId)
            .ToList();

        var packsSold = productSales
            .Where(i => i.SaleUnitType == "Pack")
            .Sum(i => i.Quantity);

        var individualUnitsSold = productSales
            .Where(i => i.SaleUnitType == "SingleUnit")
            .Sum(i => i.Quantity);

        var packsRefunded = productRefunds
            .Where(r => r.SaleUnitType == "Pack")
            .Sum(r => r.Quantity);

        var individualUnitsRefunded = productRefunds
            .Where(r => r.SaleUnitType == "SingleUnit")
            .Sum(r => r.Quantity);

        // StockQuantity represents the actual individual units
        // deducted or restored, including pack conversions.
        var grossUnits = productSales.Sum(i =>
            i.StockQuantity > 0
                ? i.StockQuantity
                : i.SaleUnitType == "Pack"
                    ? i.Quantity * Math.Max(1, i.UnitsPerPackAtSale)
                    : i.Quantity);

       var refundedUnits = productRefunds.Sum(r =>
    r.StockQuantity > 0
        ? r.StockQuantity
        : r.SaleUnitType == "Pack"
            ? r.Quantity * Math.Max(1, r.UnitsPerPackAtSale)
            : r.Quantity);

        var grossRevenue = productSales.Sum(i => i.Total);
        var refundedRevenue = productRefunds.Sum(r => r.Total);

        var productName = productSales
            .OrderByDescending(i => i.SaleItemId)
            .Select(i => i.ProductNameAtSale)
            .FirstOrDefault();

        results.Add(new ProductSalesPerformanceDto
        {
            ProductId = product.ProductId,
            ProductCode = product.ProductCode ?? "",
            ProductName = string.IsNullOrWhiteSpace(productName)
                ? product.ProductName
                : productName,

            PacksSold = packsSold,
            IndividualUnitsSold = individualUnitsSold,

            GrossUnitsSold = grossUnits,
            RefundedUnits = refundedUnits,
            NetUnitsSold = Math.Max(0, grossUnits - refundedUnits),

            PacksRefunded = packsRefunded,
            IndividualUnitsRefunded = individualUnitsRefunded,

            GrossRevenue = grossRevenue,
            RefundedRevenue = refundedRevenue,
            NetRevenue = grossRevenue - refundedRevenue,

            TransactionCount = productSales
                .Select(i => i.SaleId)
                .Distinct()
                .Count()
        });
    }

    // Rank by net individual units sold.
    var rankedProducts = results
        .OrderByDescending(p => p.NetUnitsSold)
        .ThenByDescending(p => p.NetRevenue)
        .ToList();

    for (var i = 0; i < rankedProducts.Count; i++)
    {
        rankedProducts[i].Rank = i + 1;
    }

    var totalGrossUnits = results.Sum(p => p.GrossUnitsSold);
    var totalRefundedUnits = results.Sum(p => p.RefundedUnits);

// Load sales for the selected reporting period.
var trendSales = await _context.Sales
    .Where(s =>
        s.OrganisationId == organisationId &&
        s.SaleDate >= utcStart &&
        s.SaleDate < utcEnd)
    .Select(s => new
    {
        s.SaleId,
        s.SaleDate,
        s.Total
    })
    .ToListAsync();

// Calculate completed refunds against their original sales.
var trendRefunds = await _context.Refunds
    .Where(r =>
        r.RefundRequest != null &&
        r.RefundRequest.Status == "Completed" &&
        r.Sale != null &&
        r.Sale.OrganisationId == organisationId &&
        r.Sale.SaleDate >= utcStart &&
        r.Sale.SaleDate < utcEnd)
    .GroupBy(r => r.SaleId)
    .Select(g => new
    {
        SaleId = g.Key,
        Amount = g.Sum(r => r.Amount)
    })
    .ToListAsync();

var refundBySale = trendRefunds.ToDictionary(
    r => r.SaleId,
    r => r.Amount);

// Determine the chart interval.
var rangeDays = (toDate.Date - fromDate.Date).Days + 1;

var interval = rangeDays == 1
    ? "hour"
    : rangeDays <= 31
        ? "day"
        : rangeDays <= 180
            ? "week"
            : "month";

// Convert each sale into a Zimbabwe local reporting period.

var trendData = trendSales.Select(s =>
{
    var localDate = TimeZoneInfo.ConvertTimeFromUtc(
        DateTime.SpecifyKind(s.SaleDate, DateTimeKind.Utc),
        harareTimeZone);

    var period = interval switch
    {
        "hour" => localDate.ToString("yyyy-MM-dd HH:00"),
        "day" => localDate.ToString("yyyy-MM-dd"),
        "week" => GetWeekStart(localDate).ToString("yyyy-MM-dd"),
        _ => new DateTime(
            localDate.Year,
            localDate.Month,
            1).ToString("yyyy-MM-dd")
    };

    var refunded = refundBySale.TryGetValue(
        s.SaleId,
        out var amount)
        ? amount
        : 0m;

    return new
    {
        Period = period,
        Revenue = s.Total - refunded,
        s.SaleId
    };
}).ToList();

var trendUnits = saleItems
    .Select(i =>
    {
        var localDate = TimeZoneInfo.ConvertTimeFromUtc(
            DateTime.SpecifyKind(i.SaleDate, DateTimeKind.Utc),
            harareTimeZone);

        var period = interval switch
        {
            "hour" => localDate.ToString("yyyy-MM-dd HH:00"),
            "day" => localDate.ToString("yyyy-MM-dd"),
            "week" => GetWeekStart(localDate).ToString("yyyy-MM-dd"),
            _ => new DateTime(
                localDate.Year,
                localDate.Month,
                1).ToString("yyyy-MM-dd")
        };

        return new
        {
            Period = period,
            Units = i.StockQuantity > 0
                ? i.StockQuantity
                : i.SaleUnitType == "Pack"
                    ? i.Quantity * Math.Max(1, i.UnitsPerPackAtSale)
                    : i.Quantity
        };
    })
    .GroupBy(x => x.Period)
    .ToDictionary(
        g => g.Key,
        g => g.Sum(x => x.Units));

var trendGroups = trendData
    .GroupBy(x => x.Period)
    .ToDictionary(
        g => g.Key,
        g => new SalesTrendPointDto
        {
            Period = g.Key,
            Revenue = g.Sum(x => x.Revenue),
            Transactions = g.Select(x => x.SaleId).Distinct().Count(),
            UnitsSold = trendUnits.TryGetValue(g.Key, out var units)
                ? units
                : 0
        });
var trend = new SalesTrendDto
{
    Interval = interval,
    Points = trendGroups.Values
    .OrderBy(x => x.Period)
    .ToList()
};
    return new ProductSalesAnalyticsDto
    {
        TotalProducts = results.Count,
        Trend = trend,

        TotalUnitsSold = Math.Max(
            0,
            totalGrossUnits - totalRefundedUnits),

        TotalPacksSold = results.Sum(p => p.PacksSold),

        TotalIndividualUnitsSold =
            results.Sum(p => p.IndividualUnitsSold),

        GrossRevenue = results.Sum(p => p.GrossRevenue),

        RefundedRevenue = results.Sum(p => p.RefundedRevenue),

        NetRevenue = results.Sum(p => p.NetRevenue),

        BestSellingProduct = rankedProducts
            .FirstOrDefault(p => p.NetUnitsSold > 0),

        LeastSellingProduct = rankedProducts
            .Where(p => p.NetUnitsSold >= 0)
            .OrderBy(p => p.NetUnitsSold)
            .ThenBy(p => p.NetRevenue)
            .FirstOrDefault(),

        Products = rankedProducts
    };
}
    public async Task<DashboardDto> GetDashboardAsync()
    {
        var organisationId = CurrentOrganisationId;
        var today = DateTime.UtcNow.Date;
        var tomorrow = today.AddDays(1);

        var sales = await _context.Sales
            .Where(s =>
                s.OrganisationId == organisationId &&
                s.SaleDate >= today &&
                s.SaleDate < tomorrow)
            .Include(s => s.Items)
                .ThenInclude(i => i.Product)
            .ToListAsync();

        return new DashboardDto
        {
            TodaySales = sales.Sum(s => s.Total),

            Transactions = sales.Count,

            AverageSale = sales.Count == 0
                ? 0
                : sales.Average(s => s.Total),

            TodayProfit = sales.Sum(s =>
                s.Items.Sum(i =>
                    (i.UnitPrice - (i.Product?.CostPrice ?? 0))
                    * i.Quantity))
        };
    }

    public async Task<List<SaleListDto>> GetSalesAsync()
    {
        var organisationId = CurrentOrganisationId;

        return await _context.Sales
            .Where(s => s.OrganisationId == organisationId)
            .Include(s => s.User)
            .Include(s => s.Items)
                .ThenInclude(i => i.Product)
            .OrderByDescending(s => s.SaleDate)
            .Select(s => new SaleListDto
            {
                SaleId = s.SaleId,
                SaleDate = s.SaleDate,

                Cashier = s.User == null
                    ? "Unknown"
                    : s.User.FirstName + " " + s.User.LastName,

                Items = s.Items.Count,

                PaymentMethod = s.PaymentMethod,

                Total = s.Total,

               Profit = s.Items.Any(i =>
    i.Product == null || !i.Product.CostPrice.HasValue)
        ? (decimal?)null
        : s.Items.Sum(i =>
            (i.UnitPrice - i.Product!.CostPrice!.Value)
            * i.Quantity)
            })
            .ToListAsync();
    }

    public async Task<List<UserListDto>> GetUsersAsync()
    {
        var organisationId = CurrentOrganisationId;

        return await _context.Users
            .Where(u => u.OrganisationId == organisationId)
            .Include(u => u.Role)
            .OrderBy(u => u.FirstName)
            .Select(u => new UserListDto
            {
                UserId = u.UserId,
                FirstName = u.FirstName,
                LastName = u.LastName,
                Username = u.Username,
                Email = u.Email,
                Phone = u.Phone ?? "",
                Role = u.Role != null ? u.Role.RoleName : "Unknown",
                IsActive = u.IsActive
            })
            .ToListAsync();
    }

    public async Task CreateUserAsync(CreateUserDto dto)
    {
        var organisationId = CurrentOrganisationId;
        var fingerprint =
    _passwordService.GenerateFingerprint(dto.Password);

if (await _context.Users.AnyAsync(
    u => u.PasswordFingerprint == fingerprint))
{
    throw new InvalidOperationException(
        "This password is already assigned to another account.");
}

        if (await _context.Users.AnyAsync(u =>
                u.OrganisationId == organisationId &&
                u.Username == dto.Username))
        {
            throw new InvalidOperationException(
                "Username already exists in your organisation.");
        }

        if (await _context.Users.AnyAsync(u =>
                u.OrganisationId == organisationId &&
                u.Email == dto.Email))
        {
            throw new InvalidOperationException(
                "Email already exists in your organisation.");
        }

        // Confirm that the requested role exists.
       var requestedRole = await _context.Roles
    .FirstOrDefaultAsync(r => r.RoleId == dto.RoleId);

if (requestedRole == null)
{
    throw new ArgumentException("Invalid role.");
}

if (string.Equals(
        requestedRole.RoleName,
        "Admin",
        StringComparison.OrdinalIgnoreCase))
{
    throw new InvalidOperationException(
        "Creating administrator accounts through staff management is not permitted.");
}

        var user = new User
        {
            FirstName = dto.FirstName,
            LastName = dto.LastName,
            Username = dto.Username,
            Email = dto.Email,
            Phone = dto.Phone,
            RoleId = dto.RoleId,
            OrganisationId = organisationId,
            IsActive = dto.IsActive,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            PasswordFingerprint = fingerprint
        };

        _context.Users.Add(user);

        await _context.SaveChangesAsync();
    }

public async Task UpdateUserPasswordAsync(
    int userId,
    string newPassword)
{
    if (string.IsNullOrWhiteSpace(newPassword))
    {
        throw new ArgumentException(
            "Password cannot be empty.");
    }

    var user = await GetOrganisationUserAsync(userId);

    var fingerprint =
        _passwordService.GenerateFingerprint(newPassword);

    var fingerprintExists = await _context.Users.AnyAsync(u =>
        u.PasswordFingerprint == fingerprint &&
        u.UserId != userId);

    if (fingerprintExists)
    {
        throw new InvalidOperationException(
            "This password is already assigned to another account.");
    }

    user.PasswordHash =
        _passwordService.HashPassword(newPassword);

    user.PasswordFingerprint = fingerprint;

    await _context.SaveChangesAsync();
}
    public async Task<List<PermissionDto>> GetUserPermissionsAsync(
        int userId)
    {
        // Confirm that the target user belongs to this organisation.
        await GetOrganisationUserAsync(userId);

        var assigned = await _context.UserPermissions
            .Where(up => up.UserId == userId)
            .Select(up => up.PermissionId)
            .ToListAsync();

        return await _context.Permissions
            .Select(p => new PermissionDto
            {
                PermissionId = p.PermissionId,
                Name = p.Name,
                Assigned = assigned.Contains(p.PermissionId)
            })
            .ToListAsync();
    }

    public async Task UpdateUserPermissionsAsync(
        int userId,
        List<int> permissionIds)
    {
        // Never modify permissions for a user in another organisation.
        await GetOrganisationUserAsync(userId);

        var validPermissionIds = await _context.Permissions
            .Where(p => permissionIds.Contains(p.PermissionId))
            .Select(p => p.PermissionId)
            .ToListAsync();

        if (validPermissionIds.Count != permissionIds.Distinct().Count())
        {
            throw new ArgumentException(
                "One or more permission IDs are invalid.");
        }

        var existing = _context.UserPermissions
            .Where(up => up.UserId == userId);

        _context.UserPermissions.RemoveRange(existing);

        foreach (var permissionId in permissionIds.Distinct())
        {
            _context.UserPermissions.Add(new UserPermission
            {
                UserId = userId,
                PermissionId = permissionId
            });
        }

        await _context.SaveChangesAsync();
    }

    public async Task<SaleDetailsDto?> GetSaleDetailsAsync(int saleId)
    {
        var organisationId = CurrentOrganisationId;

        var sale = await _context.Sales
            .Where(s =>
                s.SaleId == saleId &&
                s.OrganisationId == organisationId)
            .Include(s => s.User)
            .Include(s => s.Items)
                .ThenInclude(i => i.Product)
            .FirstOrDefaultAsync();

        if (sale == null)
        {
            return null;
        }

        return new SaleDetailsDto
        {
            SaleId = sale.SaleId,
            SaleDate = sale.SaleDate,

            Cashier = sale.User == null
                ? "Unknown"
                : sale.User.FirstName + " " + sale.User.LastName,

            CustomerName = sale.CustomerName,
            PaymentMethod = sale.PaymentMethod,

            Subtotal = sale.Subtotal,
            Vat = sale.Vat,
            Total = sale.Total,

            AmountPaid = sale.AmountPaid,
            ChangeGiven = sale.ChangeGiven,

            Profit = sale.Items.Sum(i =>
                (i.UnitPrice - (i.Product?.CostPrice ?? 0))
                * i.Quantity),

            Items = sale.Items.Select(i => new SaleItemDetailsDto
            {
                SaleItemId = i.SaleItemId,
                ProductId = i.ProductId,

                ProductName = i.Product?.ProductName ?? "Unknown Product",

                Quantity = i.Quantity,
                UnitPrice = i.UnitPrice,
                CostPrice = i.Product?.CostPrice ?? 0,
                Total = i.Total,

                Profit = (i.UnitPrice - (i.Product?.CostPrice ?? 0))
                    * i.Quantity
            }).ToList()
        };
    }

    private static DateTime GetWeekStart(DateTime date)
    {
        var difference = ((int)date.DayOfWeek + 6) % 7;
        return date.Date.AddDays(-difference);
    }
}