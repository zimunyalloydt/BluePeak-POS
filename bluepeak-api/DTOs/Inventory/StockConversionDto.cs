namespace bluepeak_api.DTOs.Inventory;

public class StockConversionDto
{
    public int StockConversionId { get; set; }

    public string ConversionType { get; set; } = string.Empty;

    public int ParentProductId { get; set; }

    public string ParentProductName { get; set; } = string.Empty;

    public int ChildProductId { get; set; }

    public string ChildProductName { get; set; } = string.Empty;

    public int ParentQuantity { get; set; }

    public int UnitsPerParent { get; set; }

    public int ChildQuantity { get; set; }

    public int PerformedByUserId { get; set; }

    public string? Notes { get; set; }

    public DateTime CreatedAt { get; set; }
}
