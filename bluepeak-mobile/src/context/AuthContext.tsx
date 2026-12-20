import React, {
    createContext,
    useContext,
    useEffect,
    useState,
} from "react";

import {
    clearAuth,
    getToken,
    getUser,
    saveAuth,
    saveOfflineAuth,
    verifyOfflineLogin,
    type StoredAuthUser,
} from "../storage/authStorage";

import { login as apiLogin } from "../services/authService";

export type User = StoredAuthUser;

type AuthContextType = {
    user: User | null;
    token: string | null;
    loading: boolean;
    login: (password: string) => Promise<User>;
    logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(
    undefined
);

export function AuthProvider({
    children,
}: {
    children: React.ReactNode;
}) {
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        void restoreSession();
    }, []);

    const restoreSession = async () => {
        try {
            const storedToken = await getToken();
            const storedUser = await getUser();

            if (
                storedToken &&
                storedUser &&
                storedUser.organisationId > 0 &&
                storedUser.organisationCode
            ) {
                setToken(storedToken);
                setUser(storedUser);
            } else {
                await clearAuth();
            }
        } catch (error) {
            console.error("Failed to restore session:", error);
        } finally {
            setLoading(false);
        }
    };

    const login = async (password: string): Promise<User> => {
        if (!password) {
            throw new Error("Password is required.");
        }

        let authenticatedUser: User;
        let authenticatedToken: string | null = null;
        let online = false;

        try {
            const result = await apiLogin(password);

            authenticatedUser = {
                userId: result.userId,
                fullName: result.fullName,
                username: result.username,
                role: result.role,
                permissions: result.permissions ?? [],
                organisationId: result.organisationId,
                organisationName: result.organisationName,
                organisationCode: result.organisationCode,
                organisationAddress: result.organisationAddress,
                organisationPhoneNumber: result.organisationPhoneNumber,
                organisationEmail: result.organisationEmail,
                organisationLogoUrl: result.organisationLogoUrl,
            };

            authenticatedToken = result.token;
            online = true;

        } catch (error: any) {
            // Never fall back to offline authentication after server rejection.
            if (error?.response) {
                throw error;
            }

            const offlineUser = await verifyOfflineLogin(password);

            if (!offlineUser) {
                throw new Error(
                    "You are offline, and no matching offline account was found on this device."
                );
            }

            authenticatedUser = offlineUser;
        }

        if (
            !Number.isInteger(authenticatedUser.organisationId) ||
            authenticatedUser.organisationId < 1 ||
            !authenticatedUser.organisationCode
        ) {
            throw new Error(
                "The authenticated account's organisation details are invalid."
            );
        }

        if (online && authenticatedToken) {
            await saveAuth(authenticatedToken, authenticatedUser);

            try {
                await saveOfflineAuth(
                    authenticatedUser.username,
                    password,
                    authenticatedUser
                );
            } catch (error) {
                console.error("Failed to cache offline credentials:", error);
            }

            setToken(authenticatedToken);
        } else {
            await clearAuth();
            setToken(null);
        }

        setUser(authenticatedUser);

        console.log(
            `${online ? "Online" : "Offline"} login successful for ${authenticatedUser.organisationName}`
        );

        return authenticatedUser;
    };

    const logout = async () => {
        await clearAuth();
        setToken(null);
        setUser(null);
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                token,
                loading,
                login,
                logout,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error("useAuth must be used inside AuthProvider");
    }

    return context;
}
