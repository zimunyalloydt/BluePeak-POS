using Microsoft.EntityFrameworkCore;
using bluepeak_api.Data;
using bluepeak_api.DTOs.Authentication;
using bluepeak_api.Interfaces;
using bluepeak_api.Models;

namespace bluepeak_api.Services;

public class AuthService : IAuthService
{
    private readonly IUserRepository _userRepository;
    private readonly IPasswordService _passwordService;
    private readonly ITokenService _tokenService;
    private readonly AppDbContext _context;

    public AuthService(
        IUserRepository userRepository,
        IPasswordService passwordService,
        ITokenService tokenService,
        AppDbContext context)
    {
        _userRepository = userRepository;
        _passwordService = passwordService;
        _tokenService = tokenService;
        _context = context;
    }

    public async Task<LoginResponseDto?> LoginAsync(LoginRequestDto request)
    {
        if (string.IsNullOrWhiteSpace(request.Password))
            return null;

        var fingerprint = _passwordService.GenerateFingerprint(request.Password);

        User? user;

        // TEMPORARY MIGRATION:
        // Existing accounts may not have password fingerprints.
        var migrationRequired = await _context.Users
            .AsNoTracking()
            .AnyAsync(u => u.PasswordFingerprint == null ||
                           u.PasswordFingerprint == "");

        if (migrationRequired)
        {
            // Load existing accounts to identify the password owner.
            var users = await _context.Users
                .Include(u => u.Role)
                .Include(u => u.Organisation)
                .ToListAsync();

            Console.WriteLine(
                $"[AUTH MIGRATION] Total accounts checked: {users.Count}");

            // Verify the entered password against existing BCrypt hashes.
            var matchingUsers = users
                .Where(u => _passwordService.VerifyPassword(
                    request.Password,
                    u.PasswordHash))
                .Take(2)
                .ToList();

            Console.WriteLine(
                $"[AUTH MIGRATION] Matching accounts: {matchingUsers.Count}");

            // Passwords must identify exactly one account.
            if (matchingUsers.Count == 0)
            {
                Console.WriteLine(
                    "[AUTH MIGRATION] No account matched the supplied password.");
                return null;
            }

           if (matchingUsers.Count > 1)
{
    Console.WriteLine(
        "[AUTH MIGRATION] Multiple accounts matched:");

    foreach (var matchedUser in matchingUsers)
    {
        Console.WriteLine(
            $"UserId: {matchedUser.UserId}, " +
            $"Username: {matchedUser.Username}, " +
            $"OrganisationId: {matchedUser.OrganisationId}");
    }

    Console.WriteLine(
        "[AUTH MIGRATION] Login rejected because passwords are not unique.");

    return null;
}

            user = matchingUsers[0];

            // Assign the fingerprint to the existing account if missing,
            // otherwise verify it matches.
            if (string.IsNullOrWhiteSpace(user.PasswordFingerprint))
            {
                user.PasswordFingerprint = fingerprint;

                Console.WriteLine(
                    $"[AUTH MIGRATION] Migrating account ID: {user.UserId}");

                await _context.SaveChangesAsync();

                Console.WriteLine(
                    "[AUTH MIGRATION] Fingerprint saved successfully.");
            }
            else if (user.PasswordFingerprint != fingerprint)
            {
                return null;
            }
        }
        else
        {
            // Normal password-only authentication.
            user = await _userRepository
                .GetByPasswordFingerprintAsync(fingerprint);

            if (user == null)
                return null;

            if (!_passwordService.VerifyPassword(
                    request.Password,
                    user.PasswordHash))
            {
                return null;
            }
        }

        // Account validation.
        if (!user.IsActive)
            return null;

        if (user.Organisation == null || !user.Organisation.IsActive)
            return null;

        var permissions = await _userRepository
            .GetUserPermissionsAsync(user.UserId);

        return new LoginResponseDto
        {
            UserId = user.UserId,
            Username = user.Username,
            FullName = $"{user.FirstName} {user.LastName}",
            Role = user.Role?.RoleName ?? "",

            Token = _tokenService.GenerateToken(user),

            Expiry = DateTime.UtcNow.AddHours(12),

            Permissions = permissions,

            OrganisationId = user.OrganisationId,
            OrganisationName = user.Organisation.Name,
            OrganisationCode = user.Organisation.OrganisationCode,

            OrganisationAddress = user.Organisation.Address,
            OrganisationPhoneNumber = user.Organisation.PhoneNumber,
            OrganisationEmail = user.Organisation.Email,
            OrganisationLogoUrl = user.Organisation.LogoUrl
        };
    }

    public async Task<bool> RegisterAsync(RegisterUserDto request)
    {
        // Preserve existing Coldstone registration behaviour.
        var organisation = await _userRepository
            .GetOrganisationByCodeAsync("COLDSTONE");

        if (organisation == null)
            return false;

        if (await _userRepository.UsernameExistsAsync(
                request.Username,
                organisation.OrganisationId))
        {
            return false;
        }

        var fingerprint = _passwordService
            .GenerateFingerprint(request.Password);

        if (await _userRepository
                .PasswordFingerprintExistsAsync(fingerprint))
        {
            return false;
        }

        var user = new User
        {
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Username = request.Username.Trim(),
            Email = request.Email ?? string.Empty,
            Phone = request.Phone,
            RoleId = request.RoleId,
            OrganisationId = organisation.OrganisationId,
            PasswordFingerprint = fingerprint,
            PasswordHash = _passwordService.HashPassword(request.Password),
            IsActive = true
        };

        await _userRepository.AddAsync(user);
        await _userRepository.SaveChangesAsync();

        return true;
    }

    public async Task<OrganisationRegistrationResultDto>
        RegisterOrganisationAsync(RegisterOrganisationDto request)
    {
        var organisationCode = request.OrganisationCode
            .Trim()
            .ToUpperInvariant();

        var adminFingerprint = _passwordService
            .GenerateFingerprint(request.Password);

        var organisationName = request.OrganisationName.Trim();
        var username = request.Username.Trim();
        var adminEmail = request.AdminEmail.Trim();

        var strategy = _context.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync(async () =>
        {
            // This DbContext is scoped to the registration request.
            // Clear tracking state before each execution attempt.
            _context.ChangeTracker.Clear();

            if (await _context.Organisations.AnyAsync(
                    o => o.OrganisationCode == organisationCode))
            {
                return new OrganisationRegistrationResultDto
                {
                    Success = false,
                    Message = "That organisation code is already registered."
                };
            }

            // Fail fast if the password is already in use.
            if (await _context.Users
                    .AsNoTracking()
                    .AnyAsync(u => u.PasswordFingerprint == adminFingerprint))
            {
                return new OrganisationRegistrationResultDto
                {
                    Success = false,
                    Message = "This password is already assigned to another account. Choose a different password."
                };
            }

            var adminRole = await _context.Roles
                .FirstOrDefaultAsync(r => r.RoleName == "Admin");

            if (adminRole == null)
            {
                throw new InvalidOperationException(
                    "The Admin role is missing from the database.");
            }

            await using var transaction =
                await _context.Database.BeginTransactionAsync();

            try
            {
                var organisation = new Organisation
                {
                    Name = organisationName,
                    OrganisationCode = organisationCode,
                    Address = request.Address?.Trim(),
                    PhoneNumber = request.PhoneNumber?.Trim(),
                    Email = request.Email?.Trim(),
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };

                _context.Organisations.Add(organisation);

                await _context.SaveChangesAsync();

                var admin = new User
                {
                    FirstName = request.FirstName.Trim(),
                    LastName = request.LastName.Trim(),
                    Username = username,
                    Email = adminEmail,
                    Phone = request.AdminPhone?.Trim(),
                    OrganisationId = organisation.OrganisationId,
                    RoleId = adminRole.RoleId,
                    PasswordHash = _passwordService.HashPassword(request.Password),
                    PasswordFingerprint = adminFingerprint,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow
                };

                _context.Users.Add(admin);

                await _context.SaveChangesAsync();

                // Assign all predefined permissions to the administrator.
                var permissionIds = await _context.Permissions
                    .AsNoTracking()
                    .Select(p => p.PermissionId)
                    .ToListAsync();

                foreach (var permissionId in permissionIds)
                {
                    _context.UserPermissions.Add(new UserPermission
                    {
                        UserId = admin.UserId,
                        PermissionId = permissionId
                    });
                }

                await _context.SaveChangesAsync();

                await transaction.CommitAsync();

                return new OrganisationRegistrationResultDto
                {
                    Success = true,
                    Message =
                        "Organisation and administrator registered successfully.",
                    OrganisationId = organisation.OrganisationId,
                    OrganisationName = organisation.Name,
                    OrganisationCode = organisation.OrganisationCode,
                    AdminUsername = admin.Username
                };
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync();

                var codeExists = await _context.Organisations
                    .AsNoTracking()
                    .AnyAsync(o => o.OrganisationCode == organisationCode);

                if (codeExists)
                {
                    return new OrganisationRegistrationResultDto
                    {
                        Success = false,
                        Message =
                            "That organisation code is already registered."
                    };
                }

                var fingerprintExists = await _context.Users
                    .AsNoTracking()
                    .AnyAsync(u => u.PasswordFingerprint == adminFingerprint);

                if (fingerprintExists)
                {
                    return new OrganisationRegistrationResultDto
                    {
                        Success = false,
                        Message = "This password is already assigned to another account. Choose a different password."
                    };
                }

                throw;
            }
            catch
            {
                await transaction.RollbackAsync();
                throw;
            }
        });
    }
}