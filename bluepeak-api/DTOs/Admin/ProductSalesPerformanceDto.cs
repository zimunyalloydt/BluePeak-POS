namespace bluepeak_api.DTOs.Admin;

public class ProductSalesPerformanceDto
{
    public int ProductId { get; set; }
    public string ProductCode { get; set; } = string.Empty;
    public string ProductName { get; set; } = string.Empty;

    public int PacksSold { get; set; }
    public int IndividualUnitsSold { get; set; }

    public int GrossUnitsSold { get; set; }
    public int RefundedUnits { get; set; }
    public int NetUnitsSold { get; set; }

    public int PacksRefunded { get; set; }
    public int IndividualUnitsRefunded { get; set; }

    public decimal GrossRevenue { get; set; }
    public decimal RefundedRevenue { get; set; }
    public decimal NetRevenue { get; set; }

    public int TransactionCount { get; set; }
    public int Rank { get; set; }
}

public class ProductSalesAnalyticsDto
{
    public int TotalProducts { get; set; }
    public int TotalUnitsSold { get; set; }
    public SalesTrendDto Trend { get; set; } = new();

    public int TotalPacksSold { get; set; }
    public int TotalIndividualUnitsSold { get; set; }

    public decimal GrossRevenue { get; set; }
    public decimal RefundedRevenue { get; set; }
    public decimal NetRevenue { get; set; }

    public ProductSalesPerformanceDto? BestSellingProduct { get; set; }
    public ProductSalesPerformanceDto? LeastSellingProduct { get; set; }

    public List<ProductSalesPerformanceDto> Products { get; set; } = new();
}

public class SalesTrendPointDto
{
    public string Period { get; set; } = string.Empty;
    public int UnitsSold { get; set; }
    public decimal Revenue { get; set; }
    public int Transactions { get; set; }
}

public class SalesTrendDto
{
    
    public string Interval { get; set; } = string.Empty;
    public List<SalesTrendPointDto> Points { get; set; } = new();
}
