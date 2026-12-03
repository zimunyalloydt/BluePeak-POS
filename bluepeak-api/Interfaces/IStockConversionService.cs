using bluepeak_api.DTOs.Inventory;

namespace bluepeak_api.Interfaces;

public interface IStockConversionService
{
    Task<StockConversionDto> BreakAsync(
        CreateStockConversionDto dto);

    Task<StockConversionDto> BuildAsync(
        CreateStockConversionDto dto);

    Task<IEnumerable<StockConversionDto>> GetHistoryAsync();

    Task<StockConversionDto?> GetByIdAsync(int id);
}
