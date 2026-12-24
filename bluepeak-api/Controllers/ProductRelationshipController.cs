using bluepeak_api.DTOs.Inventory;
using bluepeak_api.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace bluepeak_api.Controllers;

[ApiController]
[Authorize]
[Route("api/product-relationships")]
public class ProductRelationshipController : ControllerBase
{
    private readonly IProductRelationshipService _service;

    public ProductRelationshipController(
        IProductRelationshipService service)
    {
        _service = service;
    }

    [HttpPost]
    public async Task<IActionResult> Create(
        [FromBody] CreateProductRelationshipDto dto)
    {
        try
        {
            var result = await _service.CreateAsync(dto);
            return CreatedAtAction(
                nameof(GetForProduct),
                new { productId = result.ParentProductId },
                result);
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

    [HttpGet]
public async Task<IActionResult> GetAll()
{
    try
    {
        var relationships = await _service.GetAllAsync();

        return Ok(relationships);
    }
    catch (UnauthorizedAccessException)
    {
        return Forbid();
    }
}

    [HttpGet("product/{productId:int}")]
    public async Task<IActionResult> GetForProduct(int productId)
    {
        try
        {
            var relationships =
                await _service.GetForProductAsync(productId);

            return Ok(relationships);
        }
        catch (UnauthorizedAccessException)
        {
            return Forbid();
        }
    }
}
