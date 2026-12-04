import React, { useCallback, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Modal,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";

import {
    getProductsFromServer,
    type Product,
} from "../../services/productService";
import {
    breakStock,
    buildStock,
    createProductRelationship,
    getProductRelationships,
    getStockConversionHistory,
    type ProductRelationship,
    type StockConversion,
} from "../../services/inventoryService";

type PickerTarget = "parent" | "child" | null;

export default function PackagingScreen() {
    const [products, setProducts] = useState<Product[]>([]);
    const [relationships, setRelationships] = useState<ProductRelationship[]>([]);
    const [history, setHistory] = useState<StockConversion[]>([]);

    const [parentProduct, setParentProduct] = useState<Product | null>(null);
    const [childProduct, setChildProduct] = useState<Product | null>(null);
    const [selectedRelationship, setSelectedRelationship] =
        useState<ProductRelationship | null>(null);

    const [unitsPerParent, setUnitsPerParent] = useState("");
    const [parentQuantity, setParentQuantity] = useState("");
    const [notes, setNotes] = useState("");

    const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [saving, setSaving] = useState(false);

    const availableProducts = useMemo(
        () =>
            products.filter(
                (product) =>
                    product.isActive !== false &&
                    product.stockType === "SingleUnit"
            ),
        [products]
    );

    const selectedParent = useMemo(
        () =>
            selectedRelationship
                ? products.find(
                      (p) => p.productId === selectedRelationship.parentProductId
                  ) ?? null
                : null,
        [products, selectedRelationship]
    );

    const selectedChild = useMemo(
        () =>
            selectedRelationship
                ? products.find(
                      (p) => p.productId === selectedRelationship.childProductId
                  ) ?? null
                : null,
        [products, selectedRelationship]
    );

    const quantity = Number(parentQuantity);
    const ratio = selectedRelationship?.unitsPerParent ?? 0;
    const childQuantity = quantity * ratio;

    const getErrorMessage = (error: any): string => {
        const data = error?.response?.data;

        if (typeof data === "string") return data;
        if (typeof data?.message === "string") return data.message;
        if (typeof data?.title === "string") return data.title;
        if (typeof error?.message === "string") return error.message;

        return "Something went wrong. Please try again.";
    };

    const loadData = useCallback(async () => {
        try {
            const loadedProducts = await getProductsFromServer();
            setProducts(loadedProducts);

            const activeProducts = loadedProducts.filter(
                (product) =>
                    product.isActive !== false &&
                    product.stockType === "SingleUnit"
            );

            const relationshipResults = await Promise.allSettled(
                activeProducts.map((product) =>
                    getProductRelationships(product.productId)
                )
            );

            const relationshipMap = new Map<number, ProductRelationship>();

            relationshipResults.forEach((result) => {
                if (result.status === "fulfilled") {
                    result.value.forEach((relationship) => {
                        if (relationship.isActive) {
                            relationshipMap.set(
                                relationship.productRelationshipId,
                                relationship
                            );
                        }
                    });
                }
            });

            const loadedRelationships = Array.from(
                relationshipMap.values()
            );

            setRelationships(loadedRelationships);

            if (selectedRelationship) {
                const updatedSelection = loadedRelationships.find(
                    (item) =>
                        item.productRelationshipId ===
                        selectedRelationship.productRelationshipId
                );

                setSelectedRelationship(updatedSelection ?? null);
            }

            try {
                const loadedHistory = await getStockConversionHistory();
                setHistory(
                    [...loadedHistory].sort(
                        (a, b) =>
                            new Date(b.createdAt).getTime() -
                            new Date(a.createdAt).getTime()
                    )
                );
            } catch {
                setHistory([]);
            }
        } catch (error) {
            Alert.alert("Unable to load data", getErrorMessage(error));
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [selectedRelationship]);

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [loadData])
    );

    const refresh = () => {
        setRefreshing(true);
        loadData();
    };

    const openPicker = (target: Exclude<PickerTarget, null>) => {
        setPickerTarget(target);
    };

    const selectProduct = (product: Product) => {
        if (
            pickerTarget === "parent" &&
            childProduct?.productId === product.productId
        ) {
            Alert.alert("Invalid selection", "Parent and child products must be different.");
            return;
        }

        if (
            pickerTarget === "child" &&
            parentProduct?.productId === product.productId
        ) {
            Alert.alert("Invalid selection", "Parent and child products must be different.");
            return;
        }

        if (pickerTarget === "parent") setParentProduct(product);
        if (pickerTarget === "child") setChildProduct(product);

        setPickerTarget(null);
    };

    const handleCreateRelationship = async () => {
        const ratioValue = Number(unitsPerParent);

        if (!parentProduct || !childProduct) {
            Alert.alert("Missing products", "Select both a parent and a child product.");
            return;
        }

        if (parentProduct.productId === childProduct.productId) {
            Alert.alert("Invalid relationship", "A product cannot be linked to itself.");
            return;
        }

        if (!Number.isInteger(ratioValue) || ratioValue <= 0) {
            Alert.alert("Invalid quantity", "Units per parent must be a positive whole number.");
            return;
        }

        setSaving(true);

        try {
            const created = await createProductRelationship({
                parentProductId: parentProduct.productId,
                childProductId: childProduct.productId,
                unitsPerParent: ratioValue,
            });

            setRelationships((current) => [
                ...current.filter(
                    (item) =>
                        item.productRelationshipId !==
                        created.productRelationshipId
                ),
                created,
            ]);

            setSelectedRelationship(created);
            setParentProduct(null);
            setChildProduct(null);
            setUnitsPerParent("");

            Alert.alert("Relationship created", "The packaging relationship has been saved.");
            await loadData();
        } catch (error) {
            Alert.alert("Could not create relationship", getErrorMessage(error));
        } finally {
            setSaving(false);
        }
    };

    const executeConversion = (type: "Break" | "Build") => {
        if (!selectedRelationship) {
            Alert.alert("Select relationship", "Choose a packaging relationship first.");
            return;
        }

        if (!Number.isInteger(quantity) || quantity <= 0) {
            Alert.alert("Invalid quantity", "Enter a positive whole-number quantity.");
            return;
        }

        if (!selectedParent || !selectedChild) {
            Alert.alert("Products unavailable", "The linked products could not be loaded.");
            return;
        }

        if (type === "Break" && selectedParent.quantityInStock < quantity) {
            Alert.alert(
                "Insufficient parent stock",
                `Available parent stock: ${selectedParent.quantityInStock}.`
            );
            return;
        }

        if (type === "Build" && selectedChild.quantityInStock < childQuantity) {
            Alert.alert(
                "Insufficient child stock",
                `You need ${childQuantity} child units, but only ${selectedChild.quantityInStock} are available.`
            );
            return;
        }

        const action = type === "Break" ? "break" : "build";

        Alert.alert(
            `${action === "break" ? "Break" : "Build"} packaging`,
            type === "Break"
                ? `This will remove ${quantity} ${selectedParent.productName} from stock and add ${childQuantity} ${selectedChild.productName}. Continue?`
                : `This will remove ${childQuantity} ${selectedChild.productName} from stock and add ${quantity} ${selectedParent.productName}. Continue?`,
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Confirm",
                    onPress: async () => {
                        setSaving(true);

                        try {
                            const payload = {
                                parentProductId: selectedRelationship.parentProductId,
                                childProductId: selectedRelationship.childProductId,
                                parentQuantity: quantity,
                                notes: notes.trim() || undefined,
                            };

                            if (type === "Break") {
                                await breakStock(payload);
                            } else {
                                await buildStock(payload);
                            }

                            setParentQuantity("");
                            setNotes("");

                            Alert.alert(
                                "Conversion successful",
                                type === "Break"
                                    ? `${quantity} parent unit(s) converted into ${childQuantity} child unit(s).`
                                    : `${childQuantity} child unit(s) converted into ${quantity} parent unit(s).`
                            );

                            await loadData();
                        } catch (error) {
                            Alert.alert(
                                "Conversion failed",
                                getErrorMessage(error)
                            );
                        } finally {
                            setSaving(false);
                        }
                    },
                },
            ]
        );
    };

    const formatDate = (value: string) => {
        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return value;

        return date.toLocaleString();
    };

    if (loading) {
        return (
            <SafeAreaView style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#2563eb" />
                <Text style={styles.loadingText}>Loading packaging data...</Text>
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
                    />
                }
            >
                <View style={styles.header}>
                    <Text style={styles.title}>Packaging & Conversion</Text>
                    <Text style={styles.subtitle}>
                        Link products, break larger units into smaller units, and
                        rebuild them when needed.
                    </Text>
                </View>

                <View style={styles.infoCard}>
                    <Text style={styles.infoTitle}>How it works</Text>
                    <Text style={styles.infoText}>
                        A parent product represents the larger unit. A child product
                        represents the smaller units contained inside it.
                    </Text>
                    <Text style={styles.infoText}>
                        Example: 1 carton = 12 individual bottles.
                    </Text>
                </View>

                {/* CREATE RELATIONSHIP */}
                <View style={styles.card}>
                    <Text style={styles.sectionTitle}>1. Create packaging relationship</Text>

                    <Text style={styles.label}>Parent product</Text>
                    <Pressable
                        style={styles.selector}
                        onPress={() => openPicker("parent")}
                    >
                        <Text style={parentProduct ? styles.selectorText : styles.placeholder}>
                            {parentProduct
                                ? `${parentProduct.productCode} — ${parentProduct.productName}`
                                : "Select parent product"}
                        </Text>
                        <Text style={styles.selectorArrow}>⌄</Text>
                    </Pressable>

                    <Text style={styles.label}>Child product</Text>
                    <Pressable
                        style={styles.selector}
                        onPress={() => openPicker("child")}
                    >
                        <Text style={childProduct ? styles.selectorText : styles.placeholder}>
                            {childProduct
                                ? `${childProduct.productCode} — ${childProduct.productName}`
                                : "Select child product"}
                        </Text>
                        <Text style={styles.selectorArrow}>⌄</Text>
                    </Pressable>

                    <Text style={styles.label}>Units per parent</Text>
                    <TextInput
                        style={styles.input}
                        value={unitsPerParent}
                        onChangeText={setUnitsPerParent}
                        placeholder="e.g. 12"
                        keyboardType="number-pad"
                    />

                    {parentProduct && childProduct && Number(unitsPerParent) > 0 && (
                        <View style={styles.calculationBox}>
                            <Text style={styles.calculationText}>
                                1 {parentProduct.productName} = {unitsPerParent}{" "}
                                {childProduct.productName}
                            </Text>
                        </View>
                    )}

                    <Pressable
                        style={[
                            styles.primaryButton,
                            saving && styles.disabledButton,
                        ]}
                        onPress={handleCreateRelationship}
                        disabled={saving}
                    >
                        {saving ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <Text style={styles.primaryButtonText}>
                                Create Relationship
                            </Text>
                        )}
                    </Pressable>

                    <Text style={styles.helperText}>
                        Only active SingleUnit products are available for these
                        relationships.
                    </Text>
                </View>

                {/* EXISTING RELATIONSHIPS */}
                <View style={styles.card}>
                    <Text style={styles.sectionTitle}>2. Existing relationships</Text>

                    {relationships.length === 0 ? (
                        <Text style={styles.emptyText}>
                            No packaging relationships have been created yet.
                        </Text>
                    ) : (
                        relationships.map((relationship) => {
                            const isSelected =
                                selectedRelationship?.productRelationshipId ===
                                relationship.productRelationshipId;

                            return (
                                <Pressable
                                    key={relationship.productRelationshipId}
                                    onPress={() => {
                                        setSelectedRelationship(relationship);
                                        setParentQuantity("");
                                        setNotes("");
                                    }}
                                    style={[
                                        styles.relationshipItem,
                                        isSelected && styles.relationshipSelected,
                                    ]}
                                >
                                    <View style={styles.relationshipMain}>
                                        <Text style={styles.relationshipTitle}>
                                            {relationship.parentProductName}
                                        </Text>
                                        <Text style={styles.relationshipDetail}>
                                            {relationship.unitsPerParent} ×{" "}
                                            {relationship.childProductName}
                                        </Text>
                                    </View>
                                    <Text style={isSelected ? styles.selectedBadge : styles.selectBadge}>
                                        {isSelected ? "Selected" : "Select"}
                                    </Text>
                                </Pressable>
                            );
                        })
                    )}
                </View>

                {/* CONVERSION */}
                <View style={styles.card}>
                    <Text style={styles.sectionTitle}>3. Stock conversion</Text>

                    {!selectedRelationship ? (
                        <Text style={styles.emptyText}>
                            Select an existing relationship above to perform a
                            stock conversion.
                        </Text>
                    ) : (
                        <>
                            <View style={styles.stockRow}>
                                <View style={styles.stockBox}>
                                    <Text style={styles.stockLabel}>Parent stock</Text>
                                    <Text style={styles.stockValue}>
                                        {selectedParent?.quantityInStock ?? "—"}
                                    </Text>
                                    <Text style={styles.stockProduct}>
                                        {selectedRelationship.parentProductName}
                                    </Text>
                                </View>

                                <View style={styles.stockBox}>
                                    <Text style={styles.stockLabel}>Child stock</Text>
                                    <Text style={styles.stockValue}>
                                        {selectedChild?.quantityInStock ?? "—"}
                                    </Text>
                                    <Text style={styles.stockProduct}>
                                        {selectedRelationship.childProductName}
                                    </Text>
                                </View>
                            </View>

                            <Text style={styles.label}>Parent quantity</Text>
                            <TextInput
                                style={styles.input}
                                value={parentQuantity}
                                onChangeText={setParentQuantity}
                                placeholder="Enter number of parent units"
                                keyboardType="number-pad"
                            />

                            <View style={styles.calculationBox}>
                                <Text style={styles.calculationText}>
                                    {quantity > 0
                                        ? `${quantity} parent unit(s) = ${childQuantity} child unit(s)`
                                        : `1 parent unit = ${ratio} child unit(s)`}
                                </Text>
                            </View>

                            <Text style={styles.label}>Notes (optional)</Text>
                            <TextInput
                                style={[styles.input, styles.notesInput]}
                                value={notes}
                                onChangeText={setNotes}
                                placeholder="Reason for conversion..."
                                multiline
                                numberOfLines={3}
                            />

                            <View style={styles.actionRow}>
                                <Pressable
                                    style={[
                                        styles.breakButton,
                                        saving && styles.disabledButton,
                                    ]}
                                    onPress={() => executeConversion("Break")}
                                    disabled={saving}
                                >
                                    <Text style={styles.actionButtonText}>
                                        Break Parent
                                    </Text>
                                </Pressable>

                                <Pressable
                                    style={[
                                        styles.buildButton,
                                        saving && styles.disabledButton,
                                    ]}
                                    onPress={() => executeConversion("Build")}
                                    disabled={saving}
                                >
                                    <Text style={styles.actionButtonText}>
                                        Build Parent
                                    </Text>
                                </Pressable>
                            </View>

                            <Text style={styles.helperText}>
                                Break: decreases parent stock and increases child
                                stock. Build: decreases child stock and increases
                                parent stock.
                            </Text>
                        </>
                    )}
                </View>

                {/* HISTORY */}
                <View style={styles.card}>
                    <Text style={styles.sectionTitle}>4. Conversion history</Text>

                    {history.length === 0 ? (
                        <Text style={styles.emptyText}>
                            No stock conversions have been recorded.
                        </Text>
                    ) : (
                        history.map((item) => (
                            <View
                                key={item.stockConversionId}
                                style={styles.historyItem}
                            >
                                <View style={styles.historyHeader}>
                                    <Text
                                        style={[
                                            styles.historyType,
                                            item.conversionType.toLowerCase() === "break"
                                                ? styles.breakText
                                                : styles.buildText,
                                        ]}
                                    >
                                        {item.conversionType.toUpperCase()}
                                    </Text>
                                    <Text style={styles.historyDate}>
                                        {formatDate(item.createdAt)}
                                    </Text>
                                </View>

                                <Text style={styles.historyProducts}>
                                    {item.parentProductName} → {item.childProductName}
                                </Text>

                                <Text style={styles.historyQuantity}>
                                    Parent: {item.parentQuantity} | Child:{" "}
                                    {item.childQuantity}
                                </Text>

                                {item.notes ? (
                                    <Text style={styles.historyNotes}>
                                        Notes: {item.notes}
                                    </Text>
                                ) : null}
                            </View>
                        ))
                    )}
                </View>
            </ScrollView>

            {/* PRODUCT PICKER */}
            <Modal
                visible={pickerTarget !== null}
                transparent
                animationType="slide"
                onRequestClose={() => setPickerTarget(null)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>
                                Select {pickerTarget === "parent" ? "parent" : "child"} product
                            </Text>
                            <Pressable onPress={() => setPickerTarget(null)}>
                                <Text style={styles.modalClose}>✕</Text>
                            </Pressable>
                        </View>

                        <ScrollView>
                            {availableProducts
                                .filter((product) => {
                                    if (
                                        pickerTarget === "parent" &&
                                        childProduct?.productId === product.productId
                                    ) return false;

                                    if (
                                        pickerTarget === "child" &&
                                        parentProduct?.productId === product.productId
                                    ) return false;

                                    return true;
                                })
                                .map((product) => (
                                    <Pressable
                                        key={product.productId}
                                        style={styles.productOption}
                                        onPress={() => selectProduct(product)}
                                    >
                                        <Text style={styles.productOptionName}>
                                            {product.productName}
                                        </Text>
                                        <Text style={styles.productOptionCode}>
                                            {product.productCode} · Stock:{" "}
                                            {product.quantityInStock}
                                        </Text>
                                    </Pressable>
                                ))}

                            {availableProducts.length === 0 && (
                                <Text style={styles.emptyText}>
                                    No active SingleUnit products found.
                                </Text>
                            )}
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#f3f4f6",
    },
    content: {
        padding: 16,
        paddingBottom: 40,
    },
    loadingContainer: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#f3f4f6",
    },
    loadingText: {
        marginTop: 12,
        color: "#64748b",
    },
    header: {
        marginBottom: 18,
    },
    title: {
        fontSize: 25,
        fontWeight: "800",
        color: "#111827",
    },
    subtitle: {
        marginTop: 6,
        color: "#64748b",
        fontSize: 14,
        lineHeight: 21,
    },
    infoCard: {
        backgroundColor: "#eff6ff",
        borderColor: "#bfdbfe",
        borderWidth: 1,
        borderRadius: 12,
        padding: 14,
        marginBottom: 16,
    },
    infoTitle: {
        fontSize: 15,
        fontWeight: "800",
        color: "#1d4ed8",
        marginBottom: 5,
    },
    infoText: {
        color: "#1e40af",
        fontSize: 13,
        lineHeight: 20,
        marginTop: 3,
    },
    card: {
        backgroundColor: "#ffffff",
        borderRadius: 14,
        padding: 16,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: "#e5e7eb",
    },
    sectionTitle: {
        fontSize: 17,
        fontWeight: "800",
        color: "#111827",
        marginBottom: 16,
    },
    label: {
        fontSize: 13,
        fontWeight: "700",
        color: "#374151",
        marginBottom: 7,
        marginTop: 12,
    },
    selector: {
        minHeight: 48,
        borderWidth: 1,
        borderColor: "#d1d5db",
        borderRadius: 9,
        paddingHorizontal: 12,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: "#fff",
    },
    selectorText: {
        color: "#111827",
        flex: 1,
        fontSize: 14,
    },
    placeholder: {
        color: "#9ca3af",
        flex: 1,
        fontSize: 14,
    },
    selectorArrow: {
        fontSize: 22,
        color: "#64748b",
        marginLeft: 8,
    },
    input: {
        minHeight: 46,
        borderWidth: 1,
        borderColor: "#d1d5db",
        borderRadius: 9,
        paddingHorizontal: 12,
        color: "#111827",
        backgroundColor: "#fff",
        fontSize: 15,
    },
    notesInput: {
        minHeight: 80,
        textAlignVertical: "top",
        paddingTop: 12,
    },
    calculationBox: {
        backgroundColor: "#f0fdf4",
        borderRadius: 8,
        borderWidth: 1,
        borderColor: "#bbf7d0",
        padding: 11,
        marginTop: 12,
    },
    calculationText: {
        color: "#166534",
        fontWeight: "700",
        fontSize: 13,
    },
    primaryButton: {
        minHeight: 48,
        borderRadius: 9,
        backgroundColor: "#2563eb",
        alignItems: "center",
        justifyContent: "center",
        marginTop: 16,
    },
    primaryButtonText: {
        color: "#fff",
        fontWeight: "800",
        fontSize: 14,
    },
    disabledButton: {
        opacity: 0.55,
    },
    helperText: {
        color: "#6b7280",
        fontSize: 12,
        lineHeight: 18,
        marginTop: 10,
    },
    emptyText: {
        color: "#9ca3af",
        fontSize: 13,
        lineHeight: 20,
    },
    relationshipItem: {
        borderWidth: 1,
        borderColor: "#e5e7eb",
        borderRadius: 10,
        padding: 12,
        marginBottom: 9,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
    },
    relationshipSelected: {
        borderColor: "#2563eb",
        backgroundColor: "#eff6ff",
    },
    relationshipMain: {
        flex: 1,
        marginRight: 8,
    },
    relationshipTitle: {
        color: "#111827",
        fontWeight: "700",
        fontSize: 14,
    },
    relationshipDetail: {
        color: "#64748b",
        fontSize: 12,
        marginTop: 4,
    },
    selectedBadge: {
        color: "#1d4ed8",
        fontWeight: "800",
        fontSize: 12,
    },
    selectBadge: {
        color: "#64748b",
        fontSize: 12,
        fontWeight: "600",
    },
    stockRow: {
        flexDirection: "row",
        gap: 10,
        marginBottom: 8,
    },
    stockBox: {
        flex: 1,
        backgroundColor: "#f8fafc",
        borderRadius: 10,
        borderWidth: 1,
        borderColor: "#e2e8f0",
        padding: 12,
    },
    stockLabel: {
        color: "#64748b",
        fontSize: 12,
        fontWeight: "600",
    },
    stockValue: {
        color: "#111827",
        fontSize: 25,
        fontWeight: "800",
        marginTop: 5,
    },
    stockProduct: {
        color: "#475569",
        fontSize: 12,
        marginTop: 4,
    },
    actionRow: {
        flexDirection: "row",
        gap: 10,
        marginTop: 16,
    },
    breakButton: {
        flex: 1,
        minHeight: 48,
        backgroundColor: "#d97706",
        borderRadius: 9,
        alignItems: "center",
        justifyContent: "center",
    },
    buildButton: {
        flex: 1,
        minHeight: 48,
        backgroundColor: "#059669",
        borderRadius: 9,
        alignItems: "center",
        justifyContent: "center",
    },
    actionButtonText: {
        color: "#fff",
        fontWeight: "800",
        fontSize: 13,
    },
    historyItem: {
        borderBottomWidth: 1,
        borderBottomColor: "#e5e7eb",
        paddingVertical: 13,
    },
    historyHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 7,
    },
    historyType: {
        fontSize: 11,
        fontWeight: "900",
    },
    breakText: {
        color: "#d97706",
    },
    buildText: {
        color: "#059669",
    },
    historyDate: {
        color: "#9ca3af",
        fontSize: 10,
    },
    historyProducts: {
        color: "#111827",
        fontSize: 13,
        fontWeight: "700",
    },
    historyQuantity: {
        color: "#64748b",
        fontSize: 12,
        marginTop: 5,
    },
    historyNotes: {
        color: "#6b7280",
        fontSize: 12,
        marginTop: 5,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: "rgba(0,0,0,0.45)",
        justifyContent: "flex-end",
    },
    modalContent: {
        backgroundColor: "#fff",
        borderTopLeftRadius: 18,
        borderTopRightRadius: 18,
        padding: 18,
        maxHeight: "75%",
    },
    modalHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 12,
    },
    modalTitle: {
        color: "#111827",
        fontWeight: "800",
        fontSize: 17,
    },
    modalClose: {
        color: "#64748b",
        fontSize: 22,
        paddingHorizontal: 5,
    },
    productOption: {
        paddingVertical: 13,
        borderBottomWidth: 1,
        borderBottomColor: "#e5e7eb",
    },
    productOptionName: {
        color: "#111827",
        fontSize: 14,
        fontWeight: "700",
    },
    productOptionCode: {
        color: "#64748b",
        fontSize: 12,
        marginTop: 4,
    },
});
