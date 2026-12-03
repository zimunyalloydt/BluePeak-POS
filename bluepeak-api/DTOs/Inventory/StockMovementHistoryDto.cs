namespace bluepeak_api.DTOs.Inventory;

public class StockMovementHistoryDto
{
    public IEnumerable<StockMovementDto> Items { get; set; }
        = new List<StockMovementDto>();

    public int Page { get; set; }
    public int PageSize { get; set; }
    public int TotalCount { get; set; }
    public int TotalPages { get; set; }
}
