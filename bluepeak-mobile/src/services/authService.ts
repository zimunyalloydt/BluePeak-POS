import api from "./api";

export interface LoginRequest {
    password: string;
}

export interface LoginResponse {
    userId: number;
    fullName: string;
    username: string;
    role: string;
    token: string;
    expiry: string;
    permissions: string[];

    organisationId: number;
    organisationName: string;
    organisationCode: string;

    organisationAddress?: string | null;
    organisationPhoneNumber?: string | null;
    organisationEmail?: string | null;
    organisationLogoUrl?: string | null;
}

export async function login(
    password: string
): Promise<LoginResponse> {
    const response = await api.post<LoginResponse>(
        "/Auth/login",
        {
            password,
        }
    );

    return response.data;
}
