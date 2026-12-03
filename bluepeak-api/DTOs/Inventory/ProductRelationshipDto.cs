namespace bluepeak_api.DTOs.Inventory;

public class ProductRelationshipDto
{
    public int ProductRelationshipId { get; set; }

    public int ParentProductId { get; set; }
    public string ParentProductCode { get; set; } = string.Empty;
    public string ParentProductName { get; set; } = string.Empty;

    public int ChildProductId { get; set; }
    public string ChildProductCode { get; set; } = string.Empty;
    public string ChildProductName { get; set; } = string.Empty;

    public int UnitsPerParent { get; set; }

    public bool IsActive { get; set; }
}
