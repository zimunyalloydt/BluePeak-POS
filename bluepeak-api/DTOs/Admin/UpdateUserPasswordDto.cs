using System.ComponentModel.DataAnnotations;

namespace bluepeak_api.DTOs.Admin;

public class UpdateUserPasswordDto
{
    [Required]
    [MinLength(8)]
    [MaxLength(100)]
    public string NewPassword { get; set; } = string.Empty;
}
