using bluepeak_api.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using bluepeak_api.DTOs.Admin;

namespace bluepeak_api.Controllers;

[ApiController]
[Route("api/admin")]
[Authorize(Roles = "Admin")]
public class AdminController : ControllerBase
{
    private readonly IAdminService _service;

    public AdminController(IAdminService service)
    {
        _service = service;
    }

    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard()
    {
        return Ok(await _service.GetDashboardAsync());
    }

    [HttpPut("users/{id}/password")]
public async Task<IActionResult> UpdateUserPassword(
    int id,
    UpdateUserPasswordDto dto)
{
    await _service.UpdateUserPasswordAsync(
        id,
        dto.NewPassword);

    return Ok(new
    {
        message = "User password updated successfully."
    });
}

[HttpGet("sales/product-performance")]
public async Task<IActionResult> GetProductSalesPerformance(
    [FromQuery] DateTime fromDate,
    [FromQuery] DateTime toDate)
{
    if (fromDate > toDate)
    {
        return BadRequest(new
        {
            message = "From date cannot be after to date."
        });
    }

    var result = await _service.GetProductSalesAnalyticsAsync(
        fromDate,
        toDate);

    return Ok(result);
}

    [HttpGet("sales")]
public async Task<IActionResult> GetSales()
{
    return Ok(await _service.GetSalesAsync());
}

[HttpGet("users")]
public async Task<IActionResult> GetUsers()
{
    return Ok(await _service.GetUsersAsync());
}

[HttpGet("sales/{id}")]
public async Task<IActionResult> GetSaleDetails(int id)
{
    var sale = await _service.GetSaleDetailsAsync(id);

    if (sale == null)
        return NotFound(new
        {
            message = "Sale not found."
        });

    return Ok(sale);
}

[HttpPost("users")]
public async Task<IActionResult> CreateUser(CreateUserDto dto)
{
    await _service.CreateUserAsync(dto);

    return Ok();
}

[HttpGet("users/{id}/permissions")]
public async Task<IActionResult> GetPermissions(int id)
{
    return Ok(await _service.GetUserPermissionsAsync(id));
}

[HttpPut("users/{id}/permissions")]
public async Task<IActionResult> UpdatePermissions(
    int id,
    UpdateUserPermissionsDto dto)
{
    await _service.UpdateUserPermissionsAsync(
        id,
        dto.PermissionIds);

    return Ok();
}
}