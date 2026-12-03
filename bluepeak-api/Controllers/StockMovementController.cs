using bluepeak_api.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace bluepeak_api.Controllers;

[ApiController]
[Authorize]
[Route("api/stock-movements")]
public class StockMovementController : ControllerBase
{
    private readonly IStockMovementService _service;

    public StockMovementController(IStockMovementService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> GetHistory(
        [FromQuery] int? productId,
        [FromQuery] string? movementType,
        [FromQuery] DateTime? startDate,
        [FromQuery] DateTime? endDate,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20)
    {
        try
        {
            var result = await _service.GetHistoryAsync(
                productId,
                movementType,
                startDate,
                endDate,
                page,
                pageSize);

            return Ok(result);
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { Message = ex.Message });
        }
    }
}
