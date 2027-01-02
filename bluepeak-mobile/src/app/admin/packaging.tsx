import React, { useCallback, useMemo, useState } from "react";

import {
    ActivityIndicator,
    Alert,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import {
    getProductsFromServer,
    Product,
} from "../../services/productService";

import {
    createProductRelationship,
} from "../../services/productRelationshipService";

export default function CreatePackagingRelationshipScreen() {
    const router = useRouter();

    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [saving, setSaving] = useState(false);

    const [parentProduct, setParentProduct] =
        useState<Product | null>(null);

    const [childProduct, setChildProduct] =
        useState<Product | null>(null);

    const [unitsPerParent, setUnitsPerParent] = useState("12");

    const [parentSearch, setParentSearch] = useState("");
    const [childSearch, setChildSearch] = useState("");

    const [activeSelector, setActiveSelector] =
        useState<"parent" | "child" | null>(null);

    const loadProducts = useCallback(async () => {
        try {
            const data = await getProductsFromServer();

            setProducts(
                data.filter(product => product.isActive !== false)
            );
        } catch (error: any) {
            console.error(
                "Failed to load products:",
                error?.response?.data || error
            );

            Alert.alert(
                "Loading Failed",
                error?.response?.data?.message ||
                    "Could not load products from the server."
            );
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void loadProducts();
        }, [loadProducts])
    );

    const refresh = async () => {
        setRefreshing(true);
        await loadProducts();
    };

    const parentProducts = useMemo(() => {
        return products
            .filter(product =>
                product.stockType === "Pack" &&
                product.productId !== childProduct?.productId
            )
            .filter(product => {
                const query = parentSearch.toLowerCase().trim();

                return (
                    !query ||
                    product.productName.toLowerCase().includes(query) ||
                    product.productCode.toLowerCase().includes(query) ||
                    (product.barcode || "").toLowerCase().includes(query)
                );
            });
    }, [products, parentSearch, childProduct]);

    const childProducts = useMemo(() => {
        return products
            .filter(product =>
                product.stockType === "SingleUnit" &&
                product.productId !== parentProduct?.productId
            )
            .filter(product => {
                const query = childSearch.toLowerCase().trim();

                return (
                    !query ||
                    product.productName.toLowerCase().includes(query) ||
                    product.productCode.toLowerCase().includes(query) ||
                    (product.barcode || "").toLowerCase().includes(query)
                );
            });
    }, [products, childSearch, parentProduct]);

    const formatMoney = (value: number | null | undefined) => {
        return `$${Number(value ?? 0).toFixed(2)}`;
    };

    const selectProduct = (product: Product) => {
        if (activeSelector === "parent") {
            setParentProduct(product);
            setParentSearch("");
        }

        if (activeSelector === "child") {
            setChildProduct(product);
            setChildSearch("");
        }

        setActiveSelector(null);
    };

    const saveRelationship = async () => {
        if (!parentProduct) {
            Alert.alert(
                "Parent Required",
                "Select a parent pack product."
            );
            return;
        }

        if (!childProduct) {
            Alert.alert(
                "Child Required",
                "Select an individual child product."
            );
            return;
        }

        if (parentProduct.productId === childProduct.productId) {
            Alert.alert(
                "Invalid Relationship",
                "A product cannot be related to itself."
            );
            return;
        }

        if (
            parentProduct.stockType !== "Pack" ||
            childProduct.stockType !== "SingleUnit"
        ) {
            Alert.alert(
                "Invalid Product Types",
                "Select a Pack product as the parent and a SingleUnit product as the child."
            );
            return;
        }

        const quantity = Number(unitsPerParent);

        if (
            !Number.isInteger(quantity) ||
            quantity <= 0
        ) {
            Alert.alert(
                "Invalid Quantity",
                "Units per parent must be a positive whole number."
            );
            return;
        }

        try {
            setSaving(true);

            await createProductRelationship({
                parentProductId: parentProduct.productId,
                childProductId: childProduct.productId,
                unitsPerParent: quantity,
            });

            Alert.alert(
                "Relationship Created",
                `${parentProduct.productName} is now linked to ${childProduct.productName}.`,
                [
                    {
                        text: "OK",
                        onPress: () => router.back(),
                    },
                ]
            );
        } catch (error: any) {
            console.error(
                "Relationship creation failed:",
                error?.response?.data || error
            );

            const message =
                error?.response?.data?.message ||
                error?.response?.data?.title ||
                error?.message ||
                "Could not create the packaging relationship.";

            Alert.alert("Creation Failed", message);
        } finally {
            setSaving(false);
        }
    };

    const renderProductSelector = (
        product: Product | null,
        type: "parent" | "child"
    ) => {
        const isParent = type === "parent";

        return (
            <View style={styles.selectionCard}>
                <View style={styles.selectionHeader}>
                    <Text style={styles.selectionLabel}>
                        {isParent ? "PARENT PRODUCT" : "CHILD PRODUCT"}
                    </Text>

                    <View
                        style={[
                            styles.badge,
                            isParent ? styles.packBadge : styles.unitBadge,
                        ]}
                    >
                        <Text style={styles.badgeText}>
                            {isParent ? "PACK" : "SINGLE UNIT"}
                        </Text>
                    </View>
                </View>

                {product ? (
                    <View style={styles.selectedProduct}>
                        <View style={styles.selectedProductInfo}>
                            <Text style={styles.productName}>
                                {product.productName}
                            </Text>

                            <Text style={styles.productCode}>
                                Code: {product.productCode}
                            </Text>

                            <Text style={styles.productDetail}>
                                Selling price: {formatMoney(
                                    product.sellingPrice
                                )}
                            </Text>

                            <Text style={styles.productDetail}>
                                Stock: {product.quantityInStock} individual units
                            </Text>

                            {isParent && (
                                <Text style={styles.productDetail}>
                                    Units per pack: {product.unitsPerPack}
                                </Text>
                            )}
                        </View>

                        <Pressable
                            onPress={() => {
                                if (isParent) {
                                    setParentProduct(null);
                                } else {
                                    setChildProduct(null);
                                }
                            }}
                        >
                            <Text style={styles.removeText}>
                                Remove
                            </Text>
                        </Pressable>
                    </View>
                ) : (
                    <Text style={styles.emptySelection}>
                        No product selected.
                    </Text>
                )}

                <Pressable
                    style={styles.selectButton}
                    onPress={() => {
                        setActiveSelector(type);
                    }}
                >
                    <Text style={styles.selectButtonText}>
                        {product ? "Change Product" : "Select Product"}
                    </Text>
                </Pressable>
            </View>
        );
    };

    const availableProducts =
        activeSelector === "parent"
            ? parentProducts
            : childProducts;

    if (loading) {
        return (
            <SafeAreaView style={styles.loadingContainer}>
                <ActivityIndicator
                    size="large"
                    color="#6EE7F9"
                />

                <Text style={styles.loadingText}>
                    Loading products...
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
                keyboardShouldPersistTaps="handled"
            >
                <View style={styles.header}>
                    <Pressable
                        style={styles.backButton}
                        onPress={() => router.back()}
                    >
                        <Text style={styles.backText}>
                            ← Back
                        </Text>
                    </Pressable>

                    <Text style={styles.eyebrow}>
                        INVENTORY MANAGEMENT
                    </Text>

                    <Text style={styles.title}>
                        Create Relationship
                    </Text>

                    <Text style={styles.subtitle}>
                        Link existing products to define how
                        packaging stock is converted into individual units.
                    </Text>
                </View>

                <View style={styles.infoCard}>
                    <Text style={styles.infoTitle}>
                        How this works
                    </Text>

                    <Text style={styles.infoText}>
                        Select an existing pack product and link it
                        to an individual product. You can link multiple
                        parent products to the same child product.
                    </Text>
                </View>

                {renderProductSelector(parentProduct, "parent")}

                <View style={styles.arrowContainer}>
                    <Text style={styles.arrowText}>↓</Text>
                    <Text style={styles.arrowCaption}>
                        PACKAGING CONVERSION
                    </Text>
                </View>

                {renderProductSelector(childProduct, "child")}

                <View style={styles.quantityCard}>
                    <Text style={styles.selectionLabel}>
                        UNITS PER PARENT
                    </Text>

                    <Text style={styles.quantityDescription}>
                        How many child products are contained in one
                        parent product?
                    </Text>

                    <TextInput
                        style={styles.quantityInput}
                        value={unitsPerParent}
                        onChangeText={setUnitsPerParent}
                        keyboardType="number-pad"
                        placeholder="Enter quantity"
                        placeholderTextColor="#64748B"
                    />

                    <Text style={styles.quantityExample}>
                        Example: If one carton contains 12 bottles,
                        enter 12.
                    </Text>
                </View>

                {parentProduct && childProduct && (
                    <View style={styles.previewCard}>
                        <Text style={styles.previewTitle}>
                            RELATIONSHIP PREVIEW
                        </Text>

                        <Text style={styles.previewProduct}>
                            {parentProduct.productName}
                        </Text>

                        <Text style={styles.previewArrow}>
                            ↓
                        </Text>

                        <Text style={styles.previewRatio}>
                            1 parent = {unitsPerParent || "?"} child units
                        </Text>

                        <Text style={styles.previewProduct}>
                            {childProduct.productName}
                        </Text>
                    </View>
                )}

                <Pressable
                    style={[
                        styles.saveButton,
                        saving && styles.disabledButton,
                    ]}
                    onPress={saveRelationship}
                    disabled={saving}
                >
                    {saving ? (
                        <ActivityIndicator color="#06131D" />
                    ) : (
                        <Text style={styles.saveButtonText}>
                            Create Relationship
                        </Text>
                    )}
                </Pressable>

                <Pressable
                    style={styles.cancelButton}
                    onPress={() => router.back()}
                    disabled={saving}
                >
                    <Text style={styles.cancelButtonText}>
                        Cancel
                    </Text>
                </Pressable>
            </ScrollView>

            {activeSelector && (
                <View style={styles.modalOverlay}>
                    <View style={styles.selectorModal}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>
                                Select {activeSelector === "parent"
                                    ? "Parent Product"
                                    : "Child Product"}
                            </Text>

                            <Pressable
                                onPress={() => setActiveSelector(null)}
                            >
                                <Text style={styles.closeText}>
                                    ✕
                                </Text>
                            </Pressable>
                        </View>

                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search by name, code or barcode"
                            placeholderTextColor="#64748B"
                            value={
                                activeSelector === "parent"
                                    ? parentSearch
                                    : childSearch
                            }
                            onChangeText={
                                activeSelector === "parent"
                                    ? setParentSearch
                                    : setChildSearch
                            }
                        />

                        <ScrollView
                            style={styles.productList}
                            keyboardShouldPersistTaps="handled"
                        >
                            {availableProducts.length === 0 ? (
                                <Text style={styles.noProducts}>
                                    No matching products found.
                                </Text>
                            ) : (
                                availableProducts.map(product => (
                                    <Pressable
                                        key={product.productId}
                                        style={styles.productOption}
                                        onPress={() => selectProduct(product)}
                                    >
                                        <View style={styles.optionInfo}>
                                            <Text style={styles.optionName}>
                                                {product.productName}
                                            </Text>

                                            <Text style={styles.optionCode}>
                                                {product.productCode}
                                            </Text>

                                            <Text style={styles.optionDetail}>
                                                {formatMoney(product.sellingPrice)}
                                                {"  "}•{"  "}
                                                Stock: {product.quantityInStock}
                                            </Text>

                                            {product.stockType === "Pack" && (
                                                <Text style={styles.optionDetail}>
                                                    {product.unitsPerPack} units per pack
                                                </Text>
                                            )}
                                        </View>

                                        <Text style={styles.chooseText}>
                                            Select →
                                        </Text>
                                    </Pressable>
                                ))
                            )}
                        </ScrollView>
                    </View>
                </View>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "#07111F",
    },
    content: {
        padding: 20,
        paddingBottom: 50,
    },
    loadingContainer: {
        flex: 1,
        backgroundColor: "#07111F",
        justifyContent: "center",
        alignItems: "center",
    },
    loadingText: {
        color: "#94A3B8",
        marginTop: 14,
    },
    header: {
        marginBottom: 24,
    },
    backButton: {
        alignSelf: "flex-start",
        marginBottom: 25,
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
        marginBottom: 9,
    },
    title: {
        color: "#F8FAFC",
        fontSize: 27,
        fontWeight: "800",
    },
    subtitle: {
        color: "#94A3B8",
        fontSize: 14,
        lineHeight: 21,
        marginTop: 9,
    },
    infoCard: {
        backgroundColor: "#102337",
        borderColor: "#1E4560",
        borderWidth: 1,
        borderRadius: 15,
        padding: 17,
        marginBottom: 22,
    },
    infoTitle: {
        color: "#6EE7F9",
        fontSize: 14,
        fontWeight: "800",
        marginBottom: 7,
    },
    infoText: {
        color: "#CBD5E1",
        fontSize: 13,
        lineHeight: 20,
    },
    selectionCard: {
        backgroundColor: "#101D2D",
        borderColor: "#26394F",
        borderWidth: 1,
        borderRadius: 16,
        padding: 17,
    },
    selectionHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 16,
    },
    selectionLabel: {
        color: "#94A3B8",
        fontSize: 11,
        fontWeight: "800",
        letterSpacing: 1,
    },
    badge: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 7,
    },
    packBadge: {
        backgroundColor: "#173E5C",
    },
    unitBadge: {
        backgroundColor: "#244331",
    },
    badgeText: {
        color: "#E2E8F0",
        fontSize: 9,
        fontWeight: "800",
    },
    selectedProduct: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "flex-start",
        marginBottom: 15,
    },
    selectedProductInfo: {
        flex: 1,
        paddingRight: 10,
    },
    productName: {
        color: "#F8FAFC",
        fontSize: 17,
        fontWeight: "700",
    },
    productCode: {
        color: "#94A3B8",
        fontSize: 12,
        marginTop: 5,
    },
    productDetail: {
        color: "#CBD5E1",
        fontSize: 12,
        marginTop: 7,
    },
    removeText: {
        color: "#F87171",
        fontSize: 12,
        fontWeight: "700",
    },
    emptySelection: {
        color: "#64748B",
        fontSize: 13,
        marginBottom: 15,
    },
    selectButton: {
        backgroundColor: "#172D43",
        borderColor: "#31536F",
        borderWidth: 1,
        borderRadius: 10,
        padding: 13,
        alignItems: "center",
    },
    selectButtonText: {
        color: "#6EE7F9",
        fontWeight: "700",
        fontSize: 13,
    },
    arrowContainer: {
        alignItems: "center",
        paddingVertical: 15,
    },
    arrowText: {
        color: "#6EE7F9",
        fontSize: 26,
        fontWeight: "700",
    },
    arrowCaption: {
        color: "#64748B",
        fontSize: 9,
        fontWeight: "800",
        letterSpacing: 1.5,
    },
    quantityCard: {
        backgroundColor: "#101D2D",
        borderColor: "#26394F",
        borderWidth: 1,
        borderRadius: 16,
        padding: 17,
        marginTop: 22,
    },
    quantityDescription: {
        color: "#94A3B8",
        fontSize: 12,
        lineHeight: 18,
        marginTop: 9,
    },
    quantityInput: {
        backgroundColor: "#07111F",
        borderColor: "#31536F",
        borderWidth: 1,
        borderRadius: 10,
        color: "#F8FAFC",
        fontSize: 22,
        fontWeight: "700",
        padding: 15,
        marginTop: 15,
    },
    quantityExample: {
        color: "#64748B",
        fontSize: 11,
        marginTop: 10,
        lineHeight: 17,
    },
    previewCard: {
        backgroundColor: "#102B35",
        borderColor: "#23616A",
        borderWidth: 1,
        borderRadius: 15,
        padding: 18,
        marginTop: 20,
        alignItems: "center",
    },
    previewTitle: {
        color: "#6EE7F9",
        fontSize: 10,
        fontWeight: "800",
        letterSpacing: 1.5,
        marginBottom: 15,
    },
    previewProduct: {
        color: "#F8FAFC",
        fontSize: 14,
        fontWeight: "700",
        textAlign: "center",
    },
    previewArrow: {
        color: "#6EE7F9",
        fontSize: 23,
        marginVertical: 7,
    },
    previewRatio: {
        color: "#6EE7F9",
        fontSize: 13,
        fontWeight: "800",
        marginBottom: 9,
    },
    saveButton: {
        backgroundColor: "#6EE7F9",
        borderRadius: 12,
        padding: 17,
        alignItems: "center",
        marginTop: 25,
    },
    disabledButton: {
        opacity: 0.6,
    },
    saveButtonText: {
        color: "#06131D",
        fontSize: 15,
        fontWeight: "900",
    },
    cancelButton: {
        padding: 15,
        alignItems: "center",
        marginTop: 5,
    },
    cancelButtonText: {
        color: "#94A3B8",
        fontWeight: "700",
    },
    modalOverlay: {
        ...StyleSheet.absoluteFill,
        backgroundColor: "rgba(0,0,0,0.8)",
        justifyContent: "center",
        padding: 15,
    },
    selectorModal: {
        backgroundColor: "#101D2D",
        borderRadius: 18,
        borderColor: "#31536F",
        borderWidth: 1,
        padding: 17,
        maxHeight: "85%",
    },
    modalHeader: {
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        marginBottom: 17,
    },
    modalTitle: {
        color: "#F8FAFC",
        fontSize: 18,
        fontWeight: "800",
    },
    closeText: {
        color: "#94A3B8",
        fontSize: 21,
    },
    searchInput: {
        backgroundColor: "#07111F",
        borderColor: "#31536F",
        borderWidth: 1,
        borderRadius: 10,
        padding: 13,
        color: "#F8FAFC",
        fontSize: 13,
        marginBottom: 12,
    },
    productList: {
        flexGrow: 0,
    },
    noProducts: {
        color: "#94A3B8",
        textAlign: "center",
        padding: 25,
    },
    productOption: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingVertical: 15,
        borderBottomColor: "#26394F",
        borderBottomWidth: 1,
    },
    optionInfo: {
        flex: 1,
        paddingRight: 10,
    },
    optionName: {
        color: "#F8FAFC",
        fontSize: 14,
        fontWeight: "700",
    },
    optionCode: {
        color: "#94A3B8",
        fontSize: 11,
        marginTop: 4,
    },
    optionDetail: {
        color: "#94A3B8",
        fontSize: 11,
        marginTop: 5,
    },
    chooseText: {
        color: "#6EE7F9",
        fontSize: 11,
        fontWeight: "800",
    },
});