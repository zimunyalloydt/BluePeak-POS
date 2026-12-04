import React, { useCallback, useEffect, useState } from "react";
import {
    ActivityIndicator,
    FlatList,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { Stack } from "expo-router";

import { getProducts, Product } from "../../services/productService";
import {
    getStockMovements,
    StockMovement,
    StockMovementHistory,
} from "../../services/inventoryService";

const PAGE_SIZE = 20;

const MOVEMENT_TYPES = [
    "All",
    "StockIn",
    "StockOut",
    "Sale",
    "Purchase",
    "Adjustment",
    "Refund",
    "ConversionBreak",
    "ConversionBuild",
];

const formatMovementType = (value: string) =>
    value
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");

const formatDate = (value: string) => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return date.toLocaleString();
};

const formatQuantity = (quantity: number) =>
    `${quantity > 0 ? "+" : ""}${quantity}`;

export default function StockMovementsScreen() {
    const [movements, setMovements] = useState<StockMovement[]>([]);
    const [products, setProducts] = useState<Product[]>([]);

    const [selectedProductId, setSelectedProductId] = useState<number | undefined>();
    const [selectedMovementType, setSelectedMovementType] = useState("All");

    const [startDate, setStartDate] = useState("");
    const [endDate, setEndDate] = useState("");

    const [page, setPage] = useState(1);
    const [history, setHistory] = useState<StockMovementHistory | null>(null);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");

    const [showProducts, setShowProducts] = useState(false);

    const loadProducts = useCallback(async () => {
        try {
            const result = await getProducts();
            setProducts(result.filter((product) => product.isActive !== false));
        } catch (err) {
            console.error("Failed to load products:", err);
        }
    }, []);

    const loadMovements = useCallback(
        async (requestedPage = 1) => {
            try {
                setError("");

                if (startDate && Number.isNaN(Date.parse(startDate))) {
                    setError("Enter a valid start date.");
                    return;
                }

                if (endDate && Number.isNaN(Date.parse(endDate))) {
                    setError("Enter a valid end date.");
                    return;
                }

                if (
                    startDate &&
                    endDate &&
                    new Date(startDate) > new Date(endDate)
                ) {
                    setError("Start date cannot be later than end date.");
                    return;
                }

                const result = await getStockMovements({
                    productId: selectedProductId,
                    movementType:
                        selectedMovementType === "All"
                            ? undefined
                            : selectedMovementType,
                    startDate: startDate
                        ? `${startDate}T00:00:00`
                        : undefined,
                    endDate: endDate
                        ? `${endDate}T23:59:59`
                        : undefined,
                    page: requestedPage,
                    pageSize: PAGE_SIZE,
                });

                setMovements(result.items);
                setHistory(result);
                setPage(result.page);
            } catch (err: any) {
                console.error("Stock movement loading error:", err);

                setError(
                    err?.response?.data?.Message ||
                    err?.message ||
                    "Unable to load stock movements."
                );
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [
            selectedProductId,
            selectedMovementType,
            startDate,
            endDate,
        ]
    );

    useEffect(() => {
        loadProducts();
    }, [loadProducts]);

    useEffect(() => {
        setLoading(true);
        loadMovements(1);
    }, [loadMovements]);

    const refresh = () => {
        setRefreshing(true);
        loadMovements(page);
    };

    const clearFilters = () => {
        setSelectedProductId(undefined);
        setSelectedMovementType("All");
        setStartDate("");
        setEndDate("");
        setPage(1);
    };

    const selectedProduct = products.find(
        (product) => product.productId === selectedProductId
    );

    const renderMovement = ({ item }: { item: StockMovement }) => {
        const isPositive = item.quantityChange > 0;

        return (
            <View style={styles.movementCard}>
                <View style={styles.cardHeader}>
                    <View style={styles.productInfo}>
                        <Text style={styles.productName}>
                            {item.productName}
                        </Text>

                        <Text style={styles.productCode}>
                            {item.productCode}
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.typeBadge,
                            item.movementType === "ConversionBreak" ||
                            item.movementType === "ConversionBuild"
                                ? styles.conversionBadge
                                : isPositive
                                    ? styles.positiveBadge
                                    : styles.negativeBadge,
                        ]}
                    >
                        <Text style={styles.typeBadgeText}>
                            {formatMovementType(item.movementType)}
                        </Text>
                    </View>
                </View>

                <View style={styles.quantityRow}>
                    <View style={styles.quantityColumn}>
                        <Text style={styles.quantityLabel}>Stock before</Text>
                        <Text style={styles.quantityValue}>
                            {item.stockBefore}
                        </Text>
                    </View>

                    <View style={styles.quantityColumn}>
                        <Text style={styles.quantityLabel}>Change</Text>
                        <Text
                            style={[
                                styles.quantityValue,
                                isPositive
                                    ? styles.positiveText
                                    : styles.negativeText,
                            ]}
                        >
                            {formatQuantity(item.quantityChange)}
                        </Text>
                    </View>

                    <View style={styles.quantityColumn}>
                        <Text style={styles.quantityLabel}>Stock after</Text>
                        <Text style={styles.quantityValue}>
                            {item.stockAfter}
                        </Text>
                    </View>
                </View>

                {item.reference ? (
                    <Text style={styles.detailText}>
                        Reference: {item.reference}
                    </Text>
                ) : null}

                {item.notes ? (
                    <Text style={styles.notes}>
                        Notes: {item.notes}
                    </Text>
                ) : null}

                <View style={styles.footer}>
                    <Text style={styles.footerText}>
                        By: {item.performedByName}
                    </Text>

                    <Text style={styles.footerText}>
                        {formatDate(item.createdAt)}
                    </Text>
                </View>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            <Stack.Screen
                options={{
                    title: "Stock Movements",
                    headerStyle: { backgroundColor: "#111827" },
                    headerTintColor: "#FFFFFF",
                }}
            />

            <View style={styles.header}>
                <Text style={styles.title}>Stock Movement History</Text>
                <Text style={styles.subtitle}>
                    Track stock changes, conversions and inventory activity.
                </Text>
            </View>

            <ScrollView
                style={styles.filters}
                contentContainerStyle={styles.filterContent}
                keyboardShouldPersistTaps="handled"
            >
                <Text style={styles.sectionTitle}>Filter movements</Text>

                <Text style={styles.inputLabel}>Product</Text>

                <Pressable
                    style={styles.productSelector}
                    onPress={() => setShowProducts(!showProducts)}
                >
                    <Text style={styles.selectorText}>
                        {selectedProduct
                            ? `${selectedProduct.productName} (${selectedProduct.productCode})`
                            : "All products"}
                    </Text>

                    <Text style={styles.selectorArrow}>
                        {showProducts ? "▲" : "▼"}
                    </Text>
                </Pressable>

                {showProducts && (
                    <View style={styles.productDropdown}>
                        <Pressable
                            style={styles.dropdownItem}
                            onPress={() => {
                                setSelectedProductId(undefined);
                                setShowProducts(false);
                                setPage(1);
                            }}
                        >
                            <Text style={styles.dropdownText}>
                                All products
                            </Text>
                        </Pressable>

                        {products.map((product) => (
                            <Pressable
                                key={product.productId}
                                style={styles.dropdownItem}
                                onPress={() => {
                                    setSelectedProductId(product.productId);
                                    setShowProducts(false);
                                    setPage(1);
                                }}
                            >
                                <Text style={styles.dropdownText}>
                                    {product.productName} ({product.productCode})
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                )}

                <Text style={styles.inputLabel}>Movement type</Text>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.typeScroll}
                >
                    {MOVEMENT_TYPES.map((type) => {
                        const selected = selectedMovementType === type;

                        return (
                            <Pressable
                                key={type}
                                onPress={() => {
                                    setSelectedMovementType(type);
                                    setPage(1);
                                }}
                                style={[
                                    styles.typeFilter,
                                    selected && styles.typeFilterSelected,
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.typeFilterText,
                                        selected && styles.typeFilterTextSelected,
                                    ]}
                                >
                                    {type === "All"
                                        ? "All"
                                        : formatMovementType(type)}
                                </Text>
                            </Pressable>
                        );
                    })}
                </ScrollView>

                <View style={styles.dateRow}>
                    <View style={styles.dateColumn}>
                        <Text style={styles.inputLabel}>Start date</Text>
                        <TextInput
                            style={styles.dateInput}
                            value={startDate}
                            onChangeText={setStartDate}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#9CA3AF"
                            autoCapitalize="none"
                        />
                    </View>

                    <View style={styles.dateColumn}>
                        <Text style={styles.inputLabel}>End date</Text>
                        <TextInput
                            style={styles.dateInput}
                            value={endDate}
                            onChangeText={setEndDate}
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#9CA3AF"
                            autoCapitalize="none"
                        />
                    </View>
                </View>

                <View style={styles.filterActions}>
                    <Pressable
                        style={styles.clearButton}
                        onPress={clearFilters}
                    >
                        <Text style={styles.clearButtonText}>
                            Clear filters
                        </Text>
                    </Pressable>

                    <Pressable
                        style={styles.applyButton}
                        onPress={() => {
                            setLoading(true);
                            setPage(1);
                            loadMovements(1);
                        }}
                    >
                        <Text style={styles.applyButtonText}>
                            Apply filters
                        </Text>
                    </Pressable>
                </View>
            </ScrollView>

            <View style={styles.resultsHeader}>
                <Text style={styles.resultsTitle}>Movement records</Text>

                <Text style={styles.resultsCount}>
                    {history?.totalCount ?? 0} records
                </Text>
            </View>

            {loading ? (
                <View style={styles.center}>
                    <ActivityIndicator size="large" color="#2563EB" />
                    <Text style={styles.loadingText}>
                        Loading stock movements...
                    </Text>
                </View>
            ) : error ? (
                <View style={styles.center}>
                    <Text style={styles.errorText}>{error}</Text>

                    <Pressable
                        style={styles.retryButton}
                        onPress={() => {
                            setLoading(true);
                            loadMovements(page);
                        }}
                    >
                        <Text style={styles.retryButtonText}>Retry</Text>
                    </Pressable>
                </View>
            ) : (
                <>
                    <FlatList
                        data={movements}
                        keyExtractor={(item) =>
                            item.stockMovementId.toString()
                        }
                        renderItem={renderMovement}
                        contentContainerStyle={styles.listContent}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={refresh}
                            />
                        }
                        ListEmptyComponent={
                            <View style={styles.emptyContainer}>
                                <Text style={styles.emptyTitle}>
                                    No stock movements found
                                </Text>

                                <Text style={styles.emptySubtitle}>
                                    Try changing your filters or date range.
                                </Text>
                            </View>
                        }
                        ListFooterComponent={
                            movements.length > 0 ? (
                                <View style={styles.pagination}>
                                    <Pressable
                                        disabled={page <= 1}
                                        style={[
                                            styles.pageButton,
                                            page <= 1 && styles.disabledButton,
                                        ]}
                                        onPress={() => {
                                            setLoading(true);
                                            loadMovements(page - 1);
                                        }}
                                    >
                                        <Text style={styles.pageButtonText}>
                                            Previous
                                        </Text>
                                    </Pressable>

                                    <Text style={styles.pageInfo}>
                                        Page {history?.page ?? page} of{" "}
                                        {history?.totalPages ?? 1}
                                    </Text>

                                    <Pressable
                                        disabled={
                                            page >= (history?.totalPages ?? 1)
                                        }
                                        style={[
                                            styles.pageButton,
                                            page >= (history?.totalPages ?? 1) &&
                                                styles.disabledButton,
                                        ]}
                                        onPress={() => {
                                            setLoading(true);
                                            loadMovements(page + 1);
                                        }}
                                    >
                                        <Text style={styles.pageButtonText}>
                                            Next
                                        </Text>
                                    </Pressable>
                                </View>
                            ) : null
                        }
                    />
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#F3F4F6",
    },
    header: {
        backgroundColor: "#111827",
        paddingHorizontal: 20,
        paddingTop: 16,
        paddingBottom: 20,
    },
    title: {
        color: "#FFFFFF",
        fontSize: 21,
        fontWeight: "800",
    },
    subtitle: {
        color: "#D1D5DB",
        fontSize: 13,
        marginTop: 5,
    },
    filters: {
        maxHeight: 330,
        backgroundColor: "#FFFFFF",
    },
    filterContent: {
        padding: 16,
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: "800",
        color: "#111827",
        marginBottom: 12,
    },
    inputLabel: {
        color: "#374151",
        fontSize: 12,
        fontWeight: "700",
        marginBottom: 7,
        marginTop: 9,
    },
    productSelector: {
        minHeight: 44,
        borderWidth: 1,
        borderColor: "#D1D5DB",
        borderRadius: 9,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
    },
    selectorText: {
        color: "#111827",
        fontSize: 13,
        flex: 1,
    },
    selectorArrow: {
        color: "#6B7280",
        marginLeft: 8,
    },
    productDropdown: {
        borderWidth: 1,
        borderColor: "#E5E7EB",
        borderRadius: 9,
        marginTop: 5,
        maxHeight: 150,
        backgroundColor: "#FFFFFF",
    },
    dropdownItem: {
        padding: 12,
        borderBottomWidth: 1,
        borderBottomColor: "#F3F4F6",
    },
    dropdownText: {
        color: "#111827",
        fontSize: 13,
    },
    typeScroll: {
        marginTop: 4,
        flexGrow: 0,
    },
    typeFilter: {
        borderWidth: 1,
        borderColor: "#D1D5DB",
        borderRadius: 20,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginRight: 7,
    },
    typeFilterSelected: {
        backgroundColor: "#1D4ED8",
        borderColor: "#1D4ED8",
    },
    typeFilterText: {
        color: "#374151",
        fontSize: 12,
        fontWeight: "600",
    },
    typeFilterTextSelected: {
        color: "#FFFFFF",
    },
    dateRow: {
        flexDirection: "row",
        gap: 12,
    },
    dateColumn: {
        flex: 1,
    },
    dateInput: {
        height: 43,
        borderWidth: 1,
        borderColor: "#D1D5DB",
        borderRadius: 8,
        paddingHorizontal: 10,
        color: "#111827",
        fontSize: 13,
    },
    filterActions: {
        flexDirection: "row",
        justifyContent: "flex-end",
        gap: 10,
        marginTop: 15,
    },
    clearButton: {
        paddingHorizontal: 15,
        paddingVertical: 11,
        borderRadius: 8,
        backgroundColor: "#E5E7EB",
    },
    clearButtonText: {
        color: "#374151",
        fontWeight: "700",
        fontSize: 12,
    },
    applyButton: {
        paddingHorizontal: 18,
        paddingVertical: 11,
        borderRadius: 8,
        backgroundColor: "#1D4ED8",
    },
    applyButtonText: {
        color: "#FFFFFF",
        fontWeight: "700",
        fontSize: 12,
    },
    resultsHeader: {
        paddingHorizontal: 16,
        paddingVertical: 13,
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
    },
    resultsTitle: {
        color: "#111827",
        fontWeight: "800",
        fontSize: 15,
    },
    resultsCount: {
        color: "#6B7280",
        fontSize: 12,
    },
    listContent: {
        paddingHorizontal: 14,
        paddingBottom: 25,
    },
    movementCard: {
        backgroundColor: "#FFFFFF",
        borderRadius: 12,
        padding: 14,
        marginBottom: 11,
        borderWidth: 1,
        borderColor: "#E5E7EB",
    },
    cardHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 8,
    },
    productInfo: {
        flex: 1,
    },
    productName: {
        color: "#111827",
        fontWeight: "800",
        fontSize: 14,
    },
    productCode: {
        color: "#6B7280",
        fontSize: 11,
        marginTop: 3,
    },
    typeBadge: {
        borderRadius: 6,
        paddingHorizontal: 9,
        paddingVertical: 6,
    },
    positiveBadge: {
        backgroundColor: "#DCFCE7",
    },
    negativeBadge: {
        backgroundColor: "#FEE2E2",
    },
    conversionBadge: {
        backgroundColor: "#EDE9FE",
    },
    typeBadgeText: {
        color: "#374151",
        fontWeight: "700",
        fontSize: 10,
    },
    quantityRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        backgroundColor: "#F9FAFB",
        borderRadius: 8,
        padding: 12,
        marginTop: 13,
        marginBottom: 10,
    },
    quantityColumn: {
        flex: 1,
        alignItems: "center",
    },
    quantityLabel: {
        fontSize: 10,
        color: "#6B7280",
        marginBottom: 5,
    },
    quantityValue: {
        fontSize: 17,
        fontWeight: "800",
        color: "#111827",
    },
    positiveText: {
        color: "#15803D",
    },
    negativeText: {
        color: "#DC2626",
    },
    detailText: {
        fontSize: 11,
        color: "#4B5563",
        marginTop: 3,
    },
    notes: {
        fontSize: 11,
        color: "#6B7280",
        marginTop: 5,
    },
    footer: {
        flexDirection: "row",
        justifyContent: "space-between",
        borderTopWidth: 1,
        borderTopColor: "#F3F4F6",
        paddingTop: 10,
        marginTop: 10,
        gap: 8,
    },
    footerText: {
        color: "#6B7280",
        fontSize: 10,
        flexShrink: 1,
    },
    center: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: 25,
    },
    loadingText: {
        color: "#6B7280",
        marginTop: 10,
        fontSize: 13,
    },
    errorText: {
        color: "#DC2626",
        textAlign: "center",
        fontSize: 13,
    },
    retryButton: {
        backgroundColor: "#1D4ED8",
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 8,
        marginTop: 15,
    },
    retryButtonText: {
        color: "#FFFFFF",
        fontWeight: "700",
    },
    emptyContainer: {
        alignItems: "center",
        padding: 35,
    },
    emptyTitle: {
        fontSize: 15,
        fontWeight: "800",
        color: "#374151",
    },
    emptySubtitle: {
        fontSize: 12,
        color: "#6B7280",
        marginTop: 7,
        textAlign: "center",
    },
    pagination: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingVertical: 18,
    },
    pageButton: {
        backgroundColor: "#1D4ED8",
        paddingHorizontal: 15,
        paddingVertical: 10,
        borderRadius: 7,
    },
    disabledButton: {
        backgroundColor: "#9CA3AF",
    },
    pageButtonText: {
        color: "#FFFFFF",
        fontWeight: "700",
        fontSize: 12,
    },
    pageInfo: {
        color: "#374151",
        fontWeight: "700",
        fontSize: 12,
    },
});