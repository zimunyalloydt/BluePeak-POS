namespace bluepeak_api.DTOs.Products;

public class ProductDto
{
    public int ProductId { get; set; }

    public string ProductCode { get; set; } = string.Empty;

    public string ProductName { get; set; } = string.Empty;

    public string? Barcode { get; set; }
    public int StockProductId { get; set; }
public int StockQuantityInStock { get; set; }

    public decimal SellingPrice { get; set; }

public decimal? SellingPricePerPack { get; set; }
    public decimal? CostPrice { get; set; }

    public decimal? Profit { get; set; }

    public string StockType { get; set; } = "SingleUnit";

    public int UnitsPerPack { get; set; }

    public int QuantityInStock { get; set; }

    // Physical stock plus stock convertible from parent products.
    public int AvailableQuantity { get; set; }

    public int? PacksInStock { get; set; }

    public int? LooseUnitsInStock { get; set; }

    public bool IsActive { get; set; }

    public string? ImageUrl { get; set; }
}