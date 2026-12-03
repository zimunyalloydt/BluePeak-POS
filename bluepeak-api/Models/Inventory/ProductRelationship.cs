using System.ComponentModel.DataAnnotations;

namespace bluepeak_api.Models;

public class ProductRelationship
{
    [Key]
    public int ProductRelationshipId { get; set; }

    public int OrganisationId { get; set; }

    // Larger packaging SKU.
    public int ParentProductId { get; set; }

    public Product? ParentProduct { get; set; }

    // Smaller packaging SKU.
    public int ChildProductId { get; set; }

    public Product? ChildProduct { get; set; }

    // Number of child SKUs contained in one parent SKU.
    public int UnitsPerParent { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
