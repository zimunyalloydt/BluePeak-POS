namespace bluepeak_api.DTOs.Sales;

public class CreateSaleItemDto
{
    public int ProductId { get; set; }

    // Number of packs or individual units sold.
    public int Quantity { get; set; }

    public string SaleUnitType { get; set; } = "SingleUnit";

    // Historical values supplied by offline transactions.
    public int? UnitsPerPackAtSale { get; set; }

    public int? StockQuantity { get; set; }

    public decimal? UnitPriceAtSale { get; set; }
}