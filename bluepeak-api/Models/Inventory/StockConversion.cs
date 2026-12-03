using System.ComponentModel.DataAnnotations;

namespace bluepeak_api.Models;

public class StockConversion
{
    [Key]
    public int StockConversionId { get; set; }

    public int OrganisationId { get; set; }

    // Break or Build.
    [Required]
    [MaxLength(20)]
    public string ConversionType { get; set; } = string.Empty;

    public int ParentProductId { get; set; }

    public int ChildProductId { get; set; }

    // Number of parent products converted.
    public int ParentQuantity { get; set; }

    // Historical conversion ratio.
    public int UnitsPerParent { get; set; }

    public int ChildQuantity { get; set; }

    public int PerformedByUserId { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<StockMovement> Movements { get; set; }
        = new List<StockMovement>();
}
