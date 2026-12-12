namespace bluepeak_api.Interfaces;

public interface IPasswordService
{
    string HashPassword(string password);

    bool VerifyPassword(string password, string passwordHash);

    string GenerateFingerprint(string password);
}