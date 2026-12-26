using bluepeak_api.DTOs.Admin;

namespace bluepeak_api.Interfaces;

public interface IAdminRepository
{
    Task<DashboardDto> GetDashboardAsync();
    Task<List<SaleListDto>> GetSalesAsync();
    Task<SaleDetailsDto?> GetSaleDetailsAsync(int saleId);
    Task<List<UserListDto>> GetUsersAsync();
    Task CreateUserAsync(CreateUserDto dto);
    Task UpdateUserPasswordAsync(
    int userId,
    string newPassword);
    

    Task<List<PermissionDto>> GetUserPermissionsAsync(int userId);

Task UpdateUserPermissionsAsync(
    int userId,
    List<int> permissionIds
);

Task<ProductSalesAnalyticsDto> GetProductSalesAnalyticsAsync(
    DateTime fromDate,
    DateTime toDate);
}