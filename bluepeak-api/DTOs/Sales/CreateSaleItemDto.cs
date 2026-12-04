namespace bluepeak_api.DTOs.Sales;

public class CreateSaleItemDto
{
    public int ProductId { get; set; }

    // Number of packs or individual units sold.
    public int Quantity { get; set; }

    public string SaleUnitType { get; set; } = "SingleUnit";

    // Historical values retained for offline sales.
    public int? UnitsPerPackAtSale { get; set; }
    public int? StockQuantity { get; set; }
    public int? StockProductIdAtSale { get; set; }
    public decimal? UnitPriceAtSale { get; set; }
}