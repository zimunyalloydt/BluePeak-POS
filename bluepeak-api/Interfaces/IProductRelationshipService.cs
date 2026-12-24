using bluepeak_api.DTOs.Inventory;

namespace bluepeak_api.Interfaces;

public interface IProductRelationshipService
{
    Task<ProductRelationshipDto> CreateAsync(
        CreateProductRelationshipDto dto);

    Task<IEnumerable<ProductRelationshipDto>> GetForProductAsync(
        int productId);

    Task<IEnumerable<ProductRelationshipDto>> GetAllAsync();
}