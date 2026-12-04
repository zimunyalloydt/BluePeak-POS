import api from "./api";

// ============================================
// TYPES
// ============================================

export interface CreateStockConversion {
    parentProductId: number;
    childProductId: number;
    parentQuantity: number;
    notes?: string;
}

export interface StockConversion {
    stockConversionId: number;
    conversionType: "Break" | "Build" | string;

    parentProductId: number;
    parentProductName: string;

    childProductId: number;
    childProductName: string;

    parentQuantity: number;
    unitsPerParent: number;
    childQuantity: number;

    performedByUserId: number;
    notes?: string | null;

    createdAt: string;
}

export interface StockMovement {
    stockMovementId: number;

    productId: number;
    productCode: string;
    productName: string;

    movementType: string;

    quantityChange: number;
    stockBefore: number;
    stockAfter: number;

    reference?: string | null;
    notes?: string | null;

    performedByUserId: number;
    performedByName: string;

    createdAt: string;
}

export interface StockMovementHistory {
    items: StockMovement[];

    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
}

export interface StockMovementFilters {
    productId?: number;
    movementType?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    pageSize?: number;
}

export interface CreateProductRelationship {
    parentProductId: number;
    childProductId: number;
    unitsPerParent: number;
}

export interface ProductRelationship {
    productRelationshipId: number;

    parentProductId: number;
    parentProductCode: string;
    parentProductName: string;

    childProductId: number;
    childProductCode: string;
    childProductName: string;

    unitsPerParent: number;

    isActive: boolean;
}

// ============================================
// STOCK CONVERSIONS
// ============================================

export async function breakStock(
    data: CreateStockConversion
): Promise<StockConversion> {
    const response = await api.post<StockConversion>(
        "/stock-conversions/break",
        data
    );

    return response.data;
}

export async function buildStock(
    data: CreateStockConversion
): Promise<StockConversion> {
    const response = await api.post<StockConversion>(
        "/stock-conversions/build",
        data
    );

    return response.data;
}

// ============================================
// CONVERSION HISTORY
// ============================================

export async function getStockConversionHistory():
    Promise<StockConversion[]> {

    const response = await api.get<StockConversion[]>(
        "/stock-conversions/history"
    );

    return response.data;
}

export async function getStockConversion(
    conversionId: number
): Promise<StockConversion> {

    const response = await api.get<StockConversion>(
        `/stock-conversions/${conversionId}`
    );

    return response.data;
}

// ============================================
// STOCK MOVEMENT HISTORY
// ============================================

export async function getStockMovements(
    filters: StockMovementFilters = {}
): Promise<StockMovementHistory> {

    const params = {
        productId: filters.productId,
        movementType: filters.movementType,
        startDate: filters.startDate,
        endDate: filters.endDate,
        page: filters.page ?? 1,
        pageSize: filters.pageSize ?? 20,
    };

    const response = await api.get<StockMovementHistory>(
        "/stock-movements",
        { params }
    );

    return response.data;
}

// ============================================
// PRODUCT PACKAGING RELATIONSHIPS
// ============================================

export async function createProductRelationship(
    data: CreateProductRelationship
): Promise<ProductRelationship> {

    const response = await api.post<ProductRelationship>(
        "/product-relationships",
        data
    );

    return response.data;
}

export async function getProductRelationships(
    productId: number
): Promise<ProductRelationship[]> {

    const response = await api.get<ProductRelationship[]>(
        `/product-relationships/product/${productId}`
    );

    return response.data;
}
