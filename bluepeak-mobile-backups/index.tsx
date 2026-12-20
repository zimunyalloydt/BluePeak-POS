import { useState } from "react";
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { router } from "expo-router";
import { useAuth } from "../context/AuthContext";

const DEFAULT_ORG_CODE = "COLDSTONE";

export default function LoginScreen() {
    const { login } = useAuth();

    const [organisationCode, setOrganisationCode] =
        useState(DEFAULT_ORG_CODE);
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);

    const handleLogin = async () => {
        if (
            !organisationCode.trim() ||
            !username.trim() ||
            !password
        ) {
            Alert.alert(
                "Login required",
                "Please enter your organisation code, username and password."
            );
            return;
        }

        try {
            setLoading(true);

            const loggedInUser = await login(
                organisationCode.trim().toUpperCase(),
                username.trim(),
                password
            );

            const role = String(
                loggedInUser.role ?? ""
            ).toLowerCase();

            if (role === "cashier") {
                router.replace("/cashier");
            } else if (role === "manager") {
                router.replace("/manager");
            } else if (
                role === "admin" ||
                role === "administrator"
            ) {
                router.replace("/admin");
            } else {
                router.replace("/dashboard");
            }
        } catch (error: any) {
            console.log(
                "LOGIN ERROR:",
                error?.response?.data || error?.message
            );

            let message =
                "Unable to connect to BluePeak.";

            if (error?.response?.status === 401) {
                message =
                    "Invalid organisation code, username or password. Check your details and try again.";
            } else if (
                error?.message?.includes(
                    "no matching offline account"
                )
            ) {
                message =
                    "You are offline, and this organisation account has not been configured for offline login on this device.";
            } else if (
                error?.message?.includes(
                    "Network Error"
                ) ||
                error?.message?.includes(
                    "Network request failed"
                ) ||
                error?.message?.includes(
                    "Unable to connect"
                )
            ) {
                message =
                    "Unable to reach the server. Check your network connection or try your previously cached offline account.";
            } else if (
                error?.message?.includes(
                    "Organisation code, username and password are required"
                )
            ) {
                message =
                    "Please enter your organisation code, username and password.";
            }

            Alert.alert("Login failed", message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={
                Platform.OS === "ios"
                    ? "padding"
                    : undefined
            }
        >
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                <View style={styles.content}>
                    {/* BRAND */}
                    <View style={styles.brandBlock}>
                        <View style={styles.brandMark}>
                            <View style={styles.brandInner} />
                        </View>
                        <Text style={styles.brand}>BLUEPEAK</Text>
                        <Text style={styles.brandSub}>
                            POINT OF SALE
                        </Text>
                    </View>

                    {/* CARD */}
                    <View style={styles.card}>
                        <Text style={styles.title}>
                            Welcome back
                        </Text>
                        <Text style={styles.caption}>
                            Sign in to your workspace
                        </Text>

                        {/* ORG CODE — EXCLUDED FROM AUTOFILL */}
                        <Text style={styles.label}>
                            Organisation Code
                        </Text>
                        <TextInput
                            value={organisationCode}
                            onChangeText={setOrganisationCode}
                            placeholder="Enter organisation code"
                            placeholderTextColor="#4A5878"
                            autoCapitalize="characters"
                            autoCorrect={false}
                            autoComplete="off"
                            textContentType="none"
                            importantForAutofill="no"
                            style={styles.input}
                            editable={!loading}
                            returnKeyType="next"
                        />
                        <Text style={styles.helper}>
                            Locked to this device · managed by
                            your administrator
                        </Text>

                        {/* USERNAME — participates in autofill */}
                        <Text style={styles.label}>Username</Text>
                        <TextInput
                            value={username}
                            onChangeText={setUsername}
                            placeholder="Enter your username"
                            placeholderTextColor="#4A5878"
                            autoCapitalize="none"
                            autoCorrect={false}
                            autoComplete="username"
                            textContentType="username"
                            style={styles.input}
                            editable={!loading}
                            returnKeyType="next"
                        />

                        {/* PASSWORD — participates in autofill */}
                        <Text style={styles.label}>Password</Text>
                        <TextInput
                            value={password}
                            onChangeText={setPassword}
                            placeholder="Enter your password"
                            placeholderTextColor="#4A5878"
                            secureTextEntry
                            autoCapitalize="none"
                            autoComplete="current-password"
                            textContentType="password"
                            style={styles.input}
                            editable={!loading}
                            returnKeyType="done"
                            onSubmitEditing={handleLogin}
                        />

                        <Pressable
                            style={[
                                styles.button,
                                loading && styles.buttonDisabled,
                            ]}
                            onPress={handleLogin}
                            disabled={loading}
                        >
                            {loading ? (
                                <ActivityIndicator color="#0A0E1A" />
                            ) : (
                                <Text style={styles.buttonText}>
                                    Sign In
                                </Text>
                            )}
                        </Pressable>

                        <Pressable
                            style={styles.registerButton}
                            onPress={() =>
                                router.push(
                                    "/register-organisation"
                                )
                            }
                            disabled={loading}
                            accessibilityRole="button"
                        >
                            <Text style={styles.registerButtonText}>
                                Register Your Organisation
                            </Text>
                        </Pressable>

                        <Text style={styles.registerHint}>
                            New to BluePeak? Set up your business
                            account.
                        </Text>
                    </View>

                    <Text style={styles.footer}>
                        BluePeak POS · Secure access
                    </Text>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#0A0E1A",
    },

    scrollContent: {
        flexGrow: 1,
        justifyContent: "center",
    },

    content: {
        paddingHorizontal: 22,
        paddingVertical: 32,
    },

    /* BRAND */
    brandBlock: {
        alignItems: "center",
        marginBottom: 28,
    },

    brandMark: {
        width: 56,
        height: 56,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#1E2A44",
        backgroundColor: "#111A2E",
        alignItems: "center",
        justifyContent: "center",
        marginBottom: 14,
    },

    brandInner: {
        width: 22,
        height: 22,
        borderRadius: 6,
        backgroundColor: "#6EE7F9",
        shadowColor: "#6EE7F9",
        shadowOpacity: 0.8,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 0 },
    },

    brand: {
        fontSize: 26,
        fontWeight: "900",
        letterSpacing: 3,
        color: "#E8EEFF",
    },

    brandSub: {
        marginTop: 6,
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 4,
        color: "#6EE7F9",
    },

    /* CARD */
    card: {
        backgroundColor: "#111A2E",
        borderRadius: 22,
        padding: 22,
        borderWidth: 1,
        borderColor: "#1E2A44",
    },

    title: {
        fontSize: 22,
        fontWeight: "900",
        color: "#E8EEFF",
    },

    caption: {
        color: "#6B7A99",
        fontSize: 12,
        marginTop: 4,
        marginBottom: 22,
    },

    label: {
        fontSize: 12,
        fontWeight: "800",
        color: "#9FAFD1",
        marginBottom: 8,
        letterSpacing: 0.4,
    },

    input: {
        height: 52,
        borderWidth: 1,
        borderColor: "#1E2A44",
        borderRadius: 12,
        paddingHorizontal: 15,
        fontSize: 15,
        color: "#E8EEFF",
        backgroundColor: "#0A0E1A",
    },

    helper: {
        color: "#4A5878",
        fontSize: 11,
        marginTop: 6,
        marginBottom: 16,
    },

    /* buttons */
    button: {
        height: 52,
        borderRadius: 12,
        backgroundColor: "#6EE7F9",
        alignItems: "center",
        justifyContent: "center",
        marginTop: 10,
    },

    buttonDisabled: {
        opacity: 0.6,
    },

    buttonText: {
        color: "#0A0E1A",
        fontSize: 15,
        fontWeight: "900",
        letterSpacing: 0.5,
    },

    registerButton: {
        minHeight: 48,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#1E2A44",
        backgroundColor: "#0A0E1A",
        alignItems: "center",
        justifyContent: "center",
        marginTop: 12,
    },

    registerButtonText: {
        color: "#C4B5FD",
        fontSize: 13,
        fontWeight: "800",
    },

    registerHint: {
        color: "#4A5878",
        fontSize: 11,
        textAlign: "center",
        marginTop: 12,
        lineHeight: 17,
    },

    footer: {
        textAlign: "center",
        marginTop: 28,
        color: "#3E4C6B",
        fontSize: 10,
        letterSpacing: 1.5,
    },
});