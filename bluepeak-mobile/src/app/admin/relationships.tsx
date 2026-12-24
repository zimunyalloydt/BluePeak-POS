import React, { useCallback, useState } from "react";

import {
    ActivityIndicator,
    Alert,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";

import { useFocusEffect, useRouter } from "expo-router";

import {
    getAllProductRelationships,
    ProductRelationship,
} from "../../services/productRelationshipService";

export default function PackagingRelationshipsScreen() {
    const router = useRouter();

    const [relationships, setRelationships] =
        useState<ProductRelationship[]>([]);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const loadRelationships = useCallback(async () => {
        try {
            const data = await getAllProductRelationships();

            setRelationships(data);
        } catch (error: any) {
            console.error(
                "Failed to load packaging relationships:",
                error?.response?.data || error
            );

            Alert.alert(
                "Loading Failed",
                error?.response?.data?.message ||
                    "Could not load packaging relationships."
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadRelationships();
        }, [loadRelationships])
    );

    const refresh = async () => {
        setRefreshing(true);
        await loadRelationships();
    };

    const formatMoney = (value: number) => {
        return `$${Number(value ?? 0).toFixed(2)}`;
    };

    const openProduct = (productId: number) => {
        router.push({
            pathname: "/admin/products/[id]",
            params: {
                id: String(productId),
            },
        });
    };

    if (loading) {
        return (
            <SafeAreaView style={styles.loadingContainer}>
                <ActivityIndicator
                    size="large"
                    color="#6EE7F9"
                />

                <Text style={styles.loadingText}>
                    Loading packaging relationships...
                </Text>
            </SafeAreaView>
        );
    }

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
                {/* HEADER */}

                <View style={styles.header}>
                    <Pressable
                        onPress={() => router.back()}
                        style={styles.backButton}
                    >
                        <Text style={styles.backText}>
                            ← Back
                        </Text>
                    </Pressable>

                    <Text style={styles.eyebrow}>
                        INVENTORY MANAGEMENT
                    </Text>

                    <Text style={styles.title}>
                        Packaging Relationships
                    </Text>

                    <Text style={styles.subtitle}>
                        Manage parent products, individual products,
                        pricing and shared inventory.
                    </Text>
                </View>

                {/* SUMMARY */}

                <View style={styles.summaryCard}>
                    <Text style={styles.summaryLabel}>
                        ACTIVE RELATIONSHIPS
                    </Text>

                    <Text style={styles.summaryValue}>
                        {relationships.length}
                    </Text>

                    <Text style={styles.summaryDescription}>
                        Parent-child product configurations
                    </Text>
                </View>

                {/* RELATIONSHIPS */}

                <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>
                        Product Relationships
                    </Text>

                    <Text style={styles.sectionCount}>
                        {relationships.length} found
                    </Text>
                </View>

                {relationships.length === 0 ? (
                    <View style={styles.emptyCard}>
                        <Text style={styles.emptyIcon}>
                            📦
                        </Text>

                        <Text style={styles.emptyTitle}>
                            No Packaging Relationships
                        </Text>

                        <Text style={styles.emptyDescription}>
                            Create a pack product and link it to
                            its individual product to see the
                            relationship here.
                        </Text>

                        <Pressable
                            style={styles.primaryButton}
                            onPress={() =>
                                router.push("/admin/packaging")
                            }
                        >
                            <Text style={styles.primaryButtonText}>
                                Create Packaging
                            </Text>
                        </Pressable>
                    </View>
                ) : (
                    relationships.map((item) => (
                        <View
                            key={item.productRelationshipId}
                            style={styles.relationshipCard}
                        >
                            {/* PARENT */}

                            <View style={styles.productSection}>
                                <View style={styles.productHeading}>
                                    <Text style={styles.productLabel}>
                                        PARENT / PACK PRODUCT
                                    </Text>

                                    <Text style={styles.productBadge}>
                                        PACK
                                    </Text>
                                </View>

                                <Text style={styles.productName}>
                                    {item.parentProductName}
                                </Text>

                                <Text style={styles.productCode}>
                                    Code: {item.parentProductCode}
                                </Text>

                                <Text style={styles.price}>
                                    {formatMoney(
                                        item.parentSellingPricePerPack
                                    )}

                                    <Text style={styles.priceCaption}>
                                        {" "}per pack
                                    </Text>
                                </Text>

                                <Pressable
                                    onPress={() =>
                                        openProduct(item.parentProductId)
                                    }
                                >
                                    <Text style={styles.viewProduct}>
                                        View parent product →
                                    </Text>
                                </Pressable>
                            </View>

                            {/* RELATIONSHIP */}

                            <View style={styles.relationshipDivider}>
                                <Text style={styles.relationshipText}>
                                    ↓ {item.unitsPerParent} individual
                                    units per pack ↓
                                </Text>
                            </View>

                            {/* CHILD */}

                            <View style={styles.productSection}>
                                <View style={styles.productHeading}>
                                    <Text style={styles.productLabel}>
                                        CHILD / INDIVIDUAL PRODUCT
                                    </Text>

                                    <Text style={styles.childBadge}>
                                        UNIT
                                    </Text>
                                </View>

                                <Text style={styles.productName}>
                                    {item.childProductName}
                                </Text>

                                <Text style={styles.productCode}>
                                    Code: {item.childProductCode}
                                </Text>

                                <Text style={styles.price}>
                                    {formatMoney(
                                        item.childSellingPrice
                                    )}

                                    <Text style={styles.priceCaption}>
                                        {" "}per unit
                                    </Text>
                                </Text>

                                <Pressable
                                    onPress={() =>
                                        openProduct(item.childProductId)
                                    }
                                >
                                    <Text style={styles.viewProduct}>
                                        View child product →
                                    </Text>
                                </Pressable>
                            </View>

                            {/* PRICING */}

                            <View style={styles.infoSection}>
                                <Text style={styles.infoHeading}>
                                    PRICING INFORMATION
                                </Text>

                                <InfoRow
                                    label="Pack selling price"
                                    value={formatMoney(
                                        item.parentSellingPricePerPack
                                    )}
                                />

                                <InfoRow
                                    label="Individual selling price"
                                    value={formatMoney(
                                        item.childSellingPrice
                                    )}
                                />

                                <InfoRow
                                    label="Cost per individual unit"
                                    value={formatMoney(
                                        item.costPricePerUnit
                                    )}
                                />

                                <InfoRow
                                    label="Cost per full pack"
                                    value={formatMoney(
                                        item.costPricePerUnit *
                                        item.unitsPerParent
                                    )}
                                />

                                <InfoRow
                                    label="Profit per full pack"
                                    value={formatMoney(
                                        item.parentSellingPricePerPack -
                                        item.costPricePerUnit *
                                        item.unitsPerParent
                                    )}
                                    highlight
                                />
                            </View>

                            {/* SHARED INVENTORY */}

                            <View style={styles.stockSection}>
                                <Text style={styles.infoHeading}>
                                    SHARED INVENTORY
                                </Text>

                                <View style={styles.stockGrid}>
                                    <StockBox
                                        label="FULL PACKS"
                                        value={item.packsInStock}
                                    />

                                    <StockBox
                                        label="LOOSE UNITS"
                                        value={item.looseUnitsInStock}
                                    />

                                    <StockBox
                                        label="TOTAL UNITS"
                                        value={item.totalUnitsInStock}
                                    />
                                </View>

                                <Text style={styles.stockNote}>
                                    Both products use the same
                                    inventory balance. Selling a pack
                                    deducts {item.unitsPerParent} units;
                                    selling an individual deducts 1.
                                </Text>
                            </View>

                            <View style={styles.statusRow}>
                                <View style={styles.statusDot} />

                                <Text style={styles.statusText}>
                                    Active relationship
                                </Text>
                            </View>
                        </View>
                    ))
                )}

                {/* FOOTER */}

                <Pressable
                    style={styles.secondaryButton}
                    onPress={() =>
                        router.push("/admin/packaging")
                    }
                >
                    <Text style={styles.secondaryButtonText}>
                        + Create New Packaging Relationship
                    </Text>
                </Pressable>
            </ScrollView>
        </SafeAreaView>
    );
}

/* REUSABLE INFORMATION ROW */

function InfoRow({
    label,
    value,
    highlight = false,
}: {
    label: string;
    value: string;
    highlight?: boolean;
}) {
    return (
        <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>
                {label}
            </Text>

            <Text
                style={[
                    styles.infoValue,
                    highlight && styles.highlightValue,
                ]}
            >
                {value}
            </Text>
        </View>
    );
}

/* REUSABLE STOCK BOX */

function StockBox({
    label,
    value,
}: {
    label: string;
    value: number;
}) {
    return (
        <View style={styles.stockBox}>
            <Text style={styles.stockValue}>
                {value}
            </Text>

            <Text style={styles.stockLabel}>
                {label}
            </Text>
        </View>
    );
}

/* STYLES */

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#0A0E1A",
    },

    loadingContainer: {
        flex: 1,
        backgroundColor: "#0A0E1A",
        justifyContent: "center",
        alignItems: "center",
    },

    loadingText: {
        color: "#94A3B8",
        marginTop: 14,
        fontSize: 14,
    },

    content: {
        padding: 20,
        paddingBottom: 50,
    },

    header: {
        marginBottom: 22,
    },

    backButton: {
        marginBottom: 24,
    },

    backText: {
        color: "#6EE7F9",
        fontSize: 15,
        fontWeight: "600",
    },

    eyebrow: {
        color: "#6EE7F9",
        fontSize: 11,
        fontWeight: "800",
        letterSpacing: 2,
        marginBottom: 8,
    },

    title: {
        color: "#FFFFFF",
        fontSize: 27,
        fontWeight: "800",
    },

    subtitle: {
        color: "#94A3B8",
        fontSize: 13,
        lineHeight: 20,
        marginTop: 8,
    },

    summaryCard: {
        backgroundColor: "#111827",
        borderWidth: 1,
        borderColor: "#263449",
        borderRadius: 18,
        padding: 20,
        marginBottom: 28,
    },

    summaryLabel: {
        color: "#94A3B8",
        fontSize: 11,
        fontWeight: "800",
        letterSpacing: 1.5,
    },

    summaryValue: {
        color: "#6EE7F9",
        fontSize: 38,
        fontWeight: "900",
        marginTop: 8,
    },

    summaryDescription: {
        color: "#64748B",
        fontSize: 12,
        marginTop: 4,
    },

    sectionHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 14,
    },

    sectionTitle: {
        color: "#FFFFFF",
        fontSize: 18,
        fontWeight: "800",
    },

    sectionCount: {
        color: "#94A3B8",
        fontSize: 12,
    },

    emptyCard: {
        backgroundColor: "#111827",
        borderRadius: 18,
        padding: 25,
        alignItems: "center",
        borderWidth: 1,
        borderColor: "#263449",
    },

    emptyIcon: {
        fontSize: 38,
        marginBottom: 12,
    },

    emptyTitle: {
        color: "#FFFFFF",
        fontSize: 17,
        fontWeight: "800",
    },

    emptyDescription: {
        color: "#94A3B8",
        textAlign: "center",
        fontSize: 13,
        lineHeight: 20,
        marginTop: 10,
        marginBottom: 20,
    },

    relationshipCard: {
        backgroundColor: "#111827",
        borderRadius: 18,
        borderWidth: 1,
        borderColor: "#263449",
        marginBottom: 18,
        overflow: "hidden",
    },

    productSection: {
        padding: 17,
    },

    productHeading: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 10,
    },

    productLabel: {
        color: "#94A3B8",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1,
    },

    productBadge: {
        color: "#FDE68A",
        backgroundColor: "#FDE68A18",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        fontSize: 10,
        fontWeight: "800",
    },

    childBadge: {
        color: "#6EE7F9",
        backgroundColor: "#6EE7F918",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 8,
        fontSize: 10,
        fontWeight: "800",
    },

    productName: {
        color: "#FFFFFF",
        fontSize: 17,
        fontWeight: "800",
    },

    productCode: {
        color: "#64748B",
        fontSize: 12,
        marginTop: 5,
    },

    price: {
        color: "#86EFAC",
        fontSize: 22,
        fontWeight: "900",
        marginTop: 12,
    },

    priceCaption: {
        color: "#94A3B8",
        fontSize: 12,
        fontWeight: "400",
    },

    viewProduct: {
        color: "#6EE7F9",
        fontSize: 12,
        fontWeight: "700",
        marginTop: 12,
    },

    relationshipDivider: {
        backgroundColor: "#1E293B",
        padding: 12,
        alignItems: "center",
    },

    relationshipText: {
        color: "#C4B5FD",
        fontSize: 12,
        fontWeight: "700",
    },

    infoSection: {
        padding: 17,
        borderTopWidth: 1,
        borderTopColor: "#263449",
    },

    infoHeading: {
        color: "#94A3B8",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1.2,
        marginBottom: 13,
    },

    infoRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingVertical: 8,
    },

    infoLabel: {
        color: "#94A3B8",
        fontSize: 12,
        flex: 1,
    },

    infoValue: {
        color: "#FFFFFF",
        fontSize: 13,
        fontWeight: "700",
    },

    highlightValue: {
        color: "#86EFAC",
    },

    stockSection: {
        padding: 17,
        borderTopWidth: 1,
        borderTopColor: "#263449",
    },

    stockGrid: {
        flexDirection: "row",
        gap: 8,
    },

    stockBox: {
        flex: 1,
        backgroundColor: "#1E293B",
        borderRadius: 12,
        padding: 12,
        alignItems: "center",
    },

    stockValue: {
        color: "#6EE7F9",
        fontSize: 23,
        fontWeight: "900",
    },

    stockLabel: {
        color: "#94A3B8",
        fontSize: 9,
        fontWeight: "800",
        marginTop: 5,
        textAlign: "center",
    },

    stockNote: {
        color: "#64748B",
        fontSize: 11,
        lineHeight: 17,
        marginTop: 14,
    },

    statusRow: {
        flexDirection: "row",
        alignItems: "center",
        padding: 15,
        borderTopWidth: 1,
        borderTopColor: "#263449",
    },

    statusDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: "#86EFAC",
        marginRight: 8,
    },

    statusText: {
        color: "#86EFAC",
        fontSize: 11,
        fontWeight: "700",
    },

    primaryButton: {
        backgroundColor: "#0891B2",
        borderRadius: 12,
        paddingHorizontal: 20,
        paddingVertical: 13,
    },

    primaryButtonText: {
        color: "#FFFFFF",
        fontSize: 13,
        fontWeight: "800",
    },

    secondaryButton: {
        backgroundColor: "#172033",
        borderWidth: 1,
        borderColor: "#334155",
        borderRadius: 14,
        padding: 17,
        alignItems: "center",
        marginTop: 10,
    },

    secondaryButtonText: {
        color: "#6EE7F9",
        fontSize: 13,
        fontWeight: "800",
    },
});