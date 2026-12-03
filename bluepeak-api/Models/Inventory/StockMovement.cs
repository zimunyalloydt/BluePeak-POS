using System.ComponentModel.DataAnnotations;

namespace bluepeak_api.Models;

public class StockMovement
{
    [Key]
    public int StockMovementId { get; set; }

    public int OrganisationId { get; set; }

    public int ProductId { get; set; }

    public Product? Product { get; set; }

    // Positive = stock received.
    // Negative = stock removed.
    public int QuantityChange { get; set; }

    public int StockBefore { get; set; }

    public int StockAfter { get; set; }

    [Required]
    [MaxLength(30)]
    public string MovementType { get; set; } = string.Empty;

    public int? StockConversionId { get; set; }

    public StockConversion? StockConversion { get; set; }

    [MaxLength(100)]
    public string? Reference { get; set; }

    [MaxLength(500)]
    public string? Notes { get; set; }

    public int PerformedByUserId { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
