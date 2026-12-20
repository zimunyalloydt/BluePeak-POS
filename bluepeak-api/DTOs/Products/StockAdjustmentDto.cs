namespace bluepeak_api.DTOs.Products;

public class StockAdjustmentDto
{
    public int Quantity { get; set; }

    public int LooseUnits { get; set; } = 0;

    public string? Reason { get; set; }
}
