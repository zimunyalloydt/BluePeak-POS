namespace bluepeak_api.DTOs.Sales;

public class CreateSaleDto
{
    public string ClientSaleId { get; set; } = string.Empty;

    public string? ReceiptToken { get; set; }

    public int UserId { get; set; }

    public string PaymentMethod { get; set; } = "Cash";

    public decimal AmountPaid { get; set; }

    public string? CustomerName { get; set; }

    public bool IsOfflineSync { get; set; }

    public List<OfflineStockConversionDto> StockConversions { get; set; }
        = new();

    public List<CreateSaleItemDto> Items { get; set; } = new();
}