namespace bluepeak_api.DTOs.Inventory;

public class StockMovementDto
{
    public int StockMovementId { get; set; }

    public int ProductId { get; set; }
    public string ProductCode { get; set; } = string.Empty;
    public string ProductName { get; set; } = string.Empty;

    public string MovementType { get; set; } = string.Empty;

    public int QuantityChange { get; set; }
    public int StockBefore { get; set; }
    public int StockAfter { get; set; }

    public string? Reference { get; set; }
    public string? Notes { get; set; }

    public int PerformedByUserId { get; set; }
    public string PerformedByName { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }
}
