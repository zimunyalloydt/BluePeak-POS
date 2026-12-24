import React, { useCallback, useRef, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    Pressable,
    View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { useAuth } from "../../context/AuthContext";
import { getAdminDashboard } from "../../services/adminService";
import { getPendingRefunds } from "../../services/refundService";

type DashboardData = {
    todaySales: number;
    todayProfit: number;
    transactions: number;
    averageSale: number;
};

const SALES_TAPS_REQUIRED = 5;
const SALES_TAP_RESET_MS = 2500;

export default function AdminDashboard() {
    const router = useRouter();
    const { user, logout } = useAuth();

    const [dashboard, setDashboard] =
        useState<DashboardData | null>(null);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [pendingRefundCount, setPendingRefundCount] =
        useState(0);

    const salesTapCount = useRef(0);
    const salesTapTimer = useRef<ReturnType<
        typeof setTimeout
    > | null>(null);

    const loadDashboard = useCallback(async () => {
        try {
            const [data, pendingRefunds] = await Promise.all([
                getAdminDashboard(),
                getPendingRefunds(),
            ]);

            setDashboard(data);
            setPendingRefundCount(pendingRefunds.length);
        } catch (error: any) {
            console.error("Dashboard error:", error);
            const message =
                error?.response?.data?.message ||
                "Failed to load dashboard.";
            Alert.alert("Dashboard Error", String(message));
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            let cancelled = false;
            const run = async () => {
                await Promise.resolve();
                if (!cancelled) {
                    await loadDashboard();
                }
            };
            run();
            return () => {
                cancelled = true;
            };
        }, [loadDashboard])
    );

    const refresh = async () => {
        setRefreshing(true);
        await loadDashboard();
    };

    const handleLogout = async () => {
        await logout();
        router.replace("/");
    };

    const handleSalesPress = () => {
        salesTapCount.current += 1;
        if (salesTapTimer.current) {
            clearTimeout(salesTapTimer.current);
        }
        if (salesTapCount.current >= SALES_TAPS_REQUIRED) {
            salesTapCount.current = 0;
            salesTapTimer.current = null;
            router.push("/admin/sales");
            return;
        }
        salesTapTimer.current = setTimeout(() => {
            salesTapCount.current = 0;
            salesTapTimer.current = null;
        }, SALES_TAP_RESET_MS);
    };

    if (loading) {
        return (
            <SafeAreaView style={styles.loadingScreen}>
                <ActivityIndicator size="large" color="#6EE7F9" />
                <Text style={styles.loadingText}>
                    Syncing control room...
                </Text>
            </SafeAreaView>
        );
    }

    const stats = [
        {
            label: "Sales",
            value: `$${(dashboard?.todaySales ?? 0).toFixed(2)}`,
            color: "#6EE7F9",
        },
        {
            label: "Profit",
            value: `$${(dashboard?.todayProfit ?? 0).toFixed(2)}`,
            color: "#86EFAC",
        },
        {
            label: "Txns",
            value: String(dashboard?.transactions ?? 0),
            color: "#FDE68A",
        },
        {
            label: "Avg",
            value: `$${(dashboard?.averageSale ?? 0).toFixed(2)}`,
            color: "#C4B5FD",
        },
    ];

    const navRows = [
        {
            key: "products",
            emoji: "🗃️",
            title: "Products",
            desc: "Manage catalog & pricing",
            route: "/admin/products",
            tint: "#6EE7F9",
        },
        {
            key: "packaging",
            emoji: "📦",
            title: "Product Creation",
            desc: "Link products, break & build packs",
            route: "/admin/packaging",
            tint: "#FDE68A",
        },
        {
    key: "relationships",
    emoji: "🔗",
    title: "Packaging Relationships",
    desc: "View pack pricing and shared inventory",
    route: "/admin/relationships",
    tint: "#A78BFA",
},
        {
            key: "prediction",
            emoji: "🧠",
            title: "Smart Inventory",
            desc: "AI stock predictions",
            route: "/admin/inventory-prediction",
            tint: "#C4B5FD",
        },
        {
            key: "movements",
            emoji: "📊",
            title: "Stock Movements",
            desc: "Movement history & stock changes",
            route: "/admin/stock-movements",
            tint: "#86EFAC",
        },
        {
            key: "users",
            emoji: "👤",
            title: "Staff",
            desc: "Manage users & roles",
            route: "/admin/users",
            tint: "#FCA5A5",
        },
        {
            key: "tasks",
            emoji: "✅",
            title: "Tasks",
            desc: "Assign & track work",
            route: "/admin/tasks",
            tint: "#93C5FD",
        },
    ] as const;

    return (
        <SafeAreaView style={styles.container}>
            <ScrollView
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={refresh}
                        tintColor="#6EE7F9"
                    />
                }
            >
                {/* TOP BAR */}
                <View style={styles.topBar}>
                    <Pressable onPress={handleSalesPress}>
                        <View style={styles.brandPill}>
                            <View style={styles.brandDot} />
                            <Text style={styles.brandText}>
                                BLUEPEAK
                            </Text>
                        </View>
                    </Pressable>

                    <Pressable
                        onPress={handleLogout}
                        style={styles.logoutButton}
                    >
                        <Text style={styles.logoutText}>
                            Sign out
                        </Text>
                    </Pressable>
                </View>

                {/* HERO */}
                <View style={styles.hero}>
                    <View style={styles.heroGlowA} />
                    <View style={styles.heroGlowB} />

                    <Text style={styles.heroEyebrow}>
                        ADMIN CONTROL ROOM
                    </Text>

                    <Text style={styles.heroTitle}>
                        Good to see you,{"\n"}
                        <Text style={styles.heroName}>
                            {user?.fullName?.split(" ")[0] ??
                                "Admin"}
                        </Text>
                    </Text>

                    <View style={styles.heroFooter}>
                        <View style={styles.heroAvatar}>
                            <Text style={styles.heroAvatarText}>
                                {user?.fullName
                                    ?.charAt(0)
                                    .toUpperCase()}
                            </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.heroRole}>
                                Administrator
                            </Text>
                            <Text style={styles.heroMeta}>
                                {dashboard?.transactions ??
                                    0}{" "}
                                transactions today
                            </Text>
                        </View>
                    </View>
                </View>

                {/* STAT STRIP */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.statStrip}
                >
                    {stats.map((s) => (
                        <View
                            key={s.label}
                            style={styles.statCard}
                        >
                            <Text
                                style={[
                                    styles.statValue,
                                    { color: s.color },
                                ]}
                            >
                                {s.value}
                            </Text>
                            <Text style={styles.statLabel}>
                                {s.label}
                            </Text>
                        </View>
                    ))}
                </ScrollView>

                {/* REFUND ALERT */}
                {pendingRefundCount > 0 && (
                    <Pressable
                        style={styles.alertCard}
                        onPress={() =>
                            router.push("/admin/refunds")
                        }
                    >
                        <View style={styles.alertIcon}>
                            <Text style={styles.alertIconText}>
                                ⚠
                            </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                            <Text style={styles.alertTitle}>
                                {pendingRefundCount} pending refund
                                {pendingRefundCount > 1
                                    ? "s"
                                    : ""}
                            </Text>
                            <Text style={styles.alertDesc}>
                                Tap to review requests
                            </Text>
                        </View>
                        <Text style={styles.alertArrow}>
                            →
                        </Text>
                    </Pressable>
                )}

                {/* SECTION */}
                <Text style={styles.sectionLabel}>
                    MANAGEMENT
                </Text>

                <View style={styles.listGroup}>
                    {navRows.map((row, idx) => (
                        <Pressable
                            key={row.key}
                            style={[
                                styles.navRow,
                                idx !== navRows.length - 1 &&
                                    styles.navRowDivider,
                            ]}
                            onPress={() => router.push(row.route)}
                        >
                            <View
                                style={[
                                    styles.navIcon,
                                    {
                                        backgroundColor:
                                            row.tint + "22",
                                        borderColor:
                                            row.tint + "55",
                                    },
                                ]}
                            >
                                <Text
                                    style={styles.navEmoji}
                                >
                                    {row.emoji}
                                </Text>
                            </View>

                            <View style={{ flex: 1 }}>
                                <Text style={styles.navTitle}>
                                    {row.title}
                                </Text>
                                <Text style={styles.navDesc}>
                                    {row.desc}
                                </Text>
                            </View>

                            <Text style={styles.navArrow}>
                                →
                            </Text>
                        </Pressable>
                    ))}
                </View>

                {/* REFUNDS AS ROW (always visible) */}
                <Text style={styles.sectionLabel}>
                    OPERATIONS
                </Text>

                <Pressable
                    style={styles.wideCard}
                    onPress={() => router.push("/admin/refunds")}
                >
                    <View style={styles.wideIcon}>
                        <Text style={styles.wideIconText}>
                            ↩
                        </Text>
                        {pendingRefundCount > 0 && (
                            <View style={styles.badge}>
                                <Text
                                    style={styles.badgeText}
                                >
                                    {pendingRefundCount}
                                </Text>
                            </View>
                        )}
                    </View>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.wideTitle}>
                            Refunds
                        </Text>
                        <Text style={styles.wideDesc}>
                            Review refund requests & issue
                            approvals
                        </Text>
                    </View>
                    <Text style={styles.navArrow}>→</Text>
                </Pressable>

                {/* REFRESH */}
                <Pressable
                    onPress={refresh}
                    style={styles.refreshButton}
                >
                    <Text style={styles.refreshButtonText}>
                        ⟳ Refresh data
                    </Text>
                </Pressable>

                <Text style={styles.footerNote}>
                    Bluepeak POS · Admin build
                </Text>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#0A0E1A",
    },

    content: {
        padding: 18,
        paddingBottom: 48,
    },

    loadingScreen: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#0A0E1A",
    },

    loadingText: {
        marginTop: 14,
        color: "#6B7A99",
        fontSize: 13,
        letterSpacing: 0.5,
    },

    /* TOP BAR */
    topBar: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 20,
    },

    brandPill: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: "#1E2A44",
        backgroundColor: "#0F1524",
    },

    brandDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: "#6EE7F9",
        marginRight: 8,
    },

    brandText: {
        color: "#D6E3FF",
        fontSize: 12,
        fontWeight: "900",
        letterSpacing: 2.5,
    },

    logoutButton: {
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: "#3A1A1F",
        backgroundColor: "#1A0F13",
    },

    logoutText: {
        color: "#FCA5A5",
        fontSize: 12,
        fontWeight: "700",
    },

    /* HERO */
    hero: {
        borderRadius: 22,
        padding: 20,
        backgroundColor: "#111A2E",
        borderWidth: 1,
        borderColor: "#1E2A44",
        marginBottom: 16,
        overflow: "hidden",
    },

    heroGlowA: {
        position: "absolute",
        top: -60,
        right: -40,
        width: 180,
        height: 180,
        borderRadius: 90,
        backgroundColor: "#6EE7F9",
        opacity: 0.14,
    },

    heroGlowB: {
        position: "absolute",
        bottom: -80,
        left: -40,
        width: 160,
        height: 160,
        borderRadius: 80,
        backgroundColor: "#C4B5FD",
        opacity: 0.12,
    },

    heroEyebrow: {
        color: "#6EE7F9",
        fontSize: 10,
        fontWeight: "900",
        letterSpacing: 2.5,
        marginBottom: 10,
    },

    heroTitle: {
        color: "#E8EEFF",
        fontSize: 22,
        fontWeight: "700",
        lineHeight: 30,
    },

    heroName: {
        color: "#FFFFFF",
        fontWeight: "900",
        fontSize: 24,
    },

    heroFooter: {
        flexDirection: "row",
        alignItems: "center",
        marginTop: 18,
    },

    heroAvatar: {
        width: 42,
        height: 42,
        borderRadius: 21,
        borderWidth: 2,
        borderColor: "#6EE7F9",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
        backgroundColor: "#0A0E1A",
    },

    heroAvatarText: {
        color: "#6EE7F9",
        fontWeight: "900",
        fontSize: 17,
    },

    heroRole: {
        color: "#E8EEFF",
        fontSize: 13,
        fontWeight: "700",
    },

    heroMeta: {
        color: "#6B7A99",
        fontSize: 11,
        marginTop: 2,
    },

    /* STAT STRIP */
    statStrip: {
        gap: 10,
        paddingRight: 4,
        marginBottom: 16,
    },

    statCard: {
        backgroundColor: "#111A2E",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#1E2A44",
        paddingHorizontal: 16,
        paddingVertical: 14,
        minWidth: 108,
    },

    statValue: {
        fontSize: 20,
        fontWeight: "900",
        marginBottom: 4,
    },

    statLabel: {
        color: "#6B7A99",
        fontSize: 11,
        fontWeight: "600",
        letterSpacing: 0.5,
    },

    /* ALERT */
    alertCard: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#2A1D07",
        borderRadius: 16,
        borderWidth: 1,
        borderColor: "#7A5410",
        padding: 14,
        marginBottom: 18,
    },

    alertIcon: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: "#7A5410",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },

    alertIconText: {
        color: "#FDE68A",
        fontSize: 16,
        fontWeight: "900",
    },

    alertTitle: {
        color: "#FDE68A",
        fontSize: 14,
        fontWeight: "800",
    },

    alertDesc: {
        color: "#B79555",
        fontSize: 11,
        marginTop: 2,
    },

    alertArrow: {
        color: "#FDE68A",
        fontSize: 18,
        marginLeft: 8,
    },

    /* SECTIONS */
    sectionLabel: {
        color: "#6B7A99",
        fontSize: 11,
        fontWeight: "900",
        letterSpacing: 2,
        marginBottom: 10,
        marginTop: 4,
    },

    listGroup: {
        backgroundColor: "#111A2E",
        borderRadius: 18,
        borderWidth: 1,
        borderColor: "#1E2A44",
        overflow: "hidden",
        marginBottom: 18,
    },

    navRow: {
        flexDirection: "row",
        alignItems: "center",
        padding: 14,
    },

    navRowDivider: {
        borderBottomWidth: 1,
        borderBottomColor: "#1A2338",
    },

    navIcon: {
        width: 42,
        height: 42,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },

    navEmoji: {
        fontSize: 18,
    },

    navTitle: {
        color: "#E8EEFF",
        fontSize: 14,
        fontWeight: "800",
    },

    navDesc: {
        color: "#6B7A99",
        fontSize: 11,
        marginTop: 2,
    },

    navArrow: {
        color: "#3E4C6B",
        fontSize: 18,
        fontWeight: "900",
    },

    /* WIDE CARD (refunds) */
    wideCard: {
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: "#111A2E",
        borderRadius: 18,
        borderWidth: 1,
        borderColor: "#1E2A44",
        padding: 14,
        marginBottom: 18,
    },

    wideIcon: {
        width: 42,
        height: 42,
        borderRadius: 12,
        backgroundColor: "#3A1A1F",
        alignItems: "center",
        justifyContent: "center",
        marginRight: 12,
    },

    wideIconText: {
        color: "#FCA5A5",
        fontSize: 18,
        fontWeight: "900",
    },

    wideTitle: {
        color: "#E8EEFF",
        fontSize: 14,
        fontWeight: "800",
    },

    wideDesc: {
        color: "#6B7A99",
        fontSize: 11,
        marginTop: 2,
    },

    badge: {
        position: "absolute",
        top: -6,
        right: -6,
        minWidth: 18,
        height: 18,
        paddingHorizontal: 4,
        borderRadius: 9,
        backgroundColor: "#DC2626",
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 2,
        borderColor: "#0A0E1A",
    },

    badgeText: {
        color: "#FFFFFF",
        fontSize: 9,
        fontWeight: "900",
    },

    /* REFRESH */
    refreshButton: {
        borderRadius: 14,
        paddingVertical: 15,
        alignItems: "center",
        borderWidth: 1,
        borderColor: "#1E2A44",
        backgroundColor: "#111A2E",
        marginTop: 4,
    },

    refreshButtonText: {
        color: "#6EE7F9",
        fontWeight: "800",
        fontSize: 13,
        letterSpacing: 0.3,
    },

    footerNote: {
        color: "#3E4C6B",
        fontSize: 10,
        textAlign: "center",
        marginTop: 18,
        letterSpacing: 1,
    },
});