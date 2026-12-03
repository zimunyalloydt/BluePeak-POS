using System.ComponentModel.DataAnnotations;

namespace bluepeak_api.DTOs.Inventory;

public class CreateProductRelationshipDto
{
    [Required]
    [Range(1, int.MaxValue)]
    public int ParentProductId { get; set; }

    [Required]
    [Range(1, int.MaxValue)]
    public int ChildProductId { get; set; }

    [Required]
    [Range(1, int.MaxValue)]
    public int UnitsPerParent { get; set; }
}
