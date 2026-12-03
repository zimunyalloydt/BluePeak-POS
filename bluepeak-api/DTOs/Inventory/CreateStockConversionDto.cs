using System.ComponentModel.DataAnnotations;

namespace bluepeak_api.DTOs.Inventory;

public class CreateStockConversionDto
{
    [Required]
    [Range(1, int.MaxValue)]
    public int ParentProductId { get; set; }

    [Required]
    [Range(1, int.MaxValue)]
    public int ChildProductId { get; set; }

    [Required]
    [Range(1, int.MaxValue)]
    public int ParentQuantity { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }
}
