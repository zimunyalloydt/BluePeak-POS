namespace bluepeak_api.DTOs.Sales;

public class CreateSaleItemDto
{
    public int ProductId { get; set; }

    // Number of packs or individual units sold.
    public int Quantity { get; set; }

    public string SaleUnitType { get; set; } = "SingleUnit";

    // Historical sale values for offline synchronisation.
    public int? UnitsPerPackAtSale { get; set; }
    public int? StockQuantity { get; set; }
    public int? StockProductIdAtSale { get; set; }
    public decimal? UnitPriceAtSale { get; set; }
}

public class OfflineStockConversionDto
{
    public int ParentProductId { get; set; }

    public int ChildProductId { get; set; }

    public int ParentQuantity { get; set; }

    public int UnitsPerPack { get; set; }

    public int UnitsPerParent { get; set; }

    public int ChildQuantity { get; set; }
}