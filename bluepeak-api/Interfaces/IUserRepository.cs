using bluepeak_api.Models;

namespace bluepeak_api.Interfaces;

public interface IUserRepository : IGenericRepository<User>
{
    Task<User?> GetByPasswordFingerprintAsync(string fingerprint);

    Task<bool> PasswordFingerprintExistsAsync(string fingerprint);

    Task<bool> UsernameExistsAsync(string username, int organisationId);

    Task<Organisation?> GetOrganisationByCodeAsync(string organisationCode);

    Task<List<string>> GetUserPermissionsAsync(int userId);
}
