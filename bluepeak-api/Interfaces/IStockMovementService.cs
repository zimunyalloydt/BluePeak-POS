using bluepeak_api.DTOs.Inventory;

namespace bluepeak_api.Interfaces;

public interface IStockMovementService
{
    Task<StockMovementHistoryDto> GetHistoryAsync(
        int? productId,
        string? movementType,
        DateTime? startDate,
        DateTime? endDate,
        int page,
        int pageSize);
}
