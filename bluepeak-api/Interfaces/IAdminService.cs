using bluepeak_api.DTOs.Admin;

namespace bluepeak_api.Interfaces;

public interface IAdminService
{
    Task<DashboardDto> GetDashboardAsync();
    Task<List<SaleListDto>> GetSalesAsync();
    Task<SaleDetailsDto?> GetSaleDetailsAsync(int saleId);
    Task<List<UserListDto>> GetUsersAsync();
    Task<List<PermissionDto>> GetUserPermissionsAsync(int userId);

    Task UpdateUserPasswordAsync(
    int userId,
    string newPassword);


Task UpdateUserPermissionsAsync(
    int userId,
    List<int> permissionIds
);

Task<ProductSalesAnalyticsDto> GetProductSalesAnalyticsAsync(
    DateTime fromDate,
    DateTime toDate);
    Task CreateUserAsync(CreateUserDto dto);
}