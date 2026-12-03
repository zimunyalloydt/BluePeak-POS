using bluepeak_api.DTOs.Inventory;
using bluepeak_api.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace bluepeak_api.Controllers;

[ApiController]
[Authorize]
[Route("api/stock-conversions")]
public class StockConversionController : ControllerBase
{
    private readonly IStockConversionService _service;

    public StockConversionController(
        IStockConversionService service)
    {
        _service = service;
    }

    [HttpPost("break")]
    public async Task<IActionResult> Break(
        [FromBody] CreateStockConversionDto dto)
    {
        try
        {
            var result = await _service.BreakAsync(dto);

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
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { Message = ex.Message });
        }
    }

    [HttpPost("build")]
    public async Task<IActionResult> Build(
        [FromBody] CreateStockConversionDto dto)
    {
        try
        {
            var result = await _service.BuildAsync(dto);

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
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { Message = ex.Message });
        }
    }

    [HttpGet("history")]
    public async Task<IActionResult> GetHistory()
    {
        try
        {
            return Ok(await _service.GetHistoryAsync());
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        try
        {
            var result = await _service.GetByIdAsync(id);

            if (result == null)
                return NotFound();

            return Ok(result);
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
    }
}
