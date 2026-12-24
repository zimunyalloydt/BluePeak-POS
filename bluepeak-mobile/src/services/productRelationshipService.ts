import api from "./api";

export interface ProductRelationship {
    productRelationshipId: number;

    parentProductId: number;
    parentProductCode: string;
    parentProductName: string;

    childProductId: number;
    childProductCode: string;
    childProductName: string;

    unitsPerParent: number;

    parentSellingPricePerPack: number;
    childSellingPrice: number;
    costPricePerUnit: number;

    totalUnitsInStock: number;
    packsInStock: number;
    looseUnitsInStock: number;

    isActive: boolean;
}

export interface CreateProductRelationshipRequest {
    parentProductId: number;
    childProductId: number;
    unitsPerParent: number;
}

/**
 * Retrieve all active packaging relationships
 * belonging to the authenticated organisation.
 */
export async function getAllProductRelationships():
    Promise<ProductRelationship[]> {

    const response = await api.get<ProductRelationship[]>(
        "/api/product-relationships"
    );

    if (!Array.isArray(response.data)) {
        throw new Error(
            "Invalid product relationships response from server."
        );
    }

    return response.data.filter(
        relationship => relationship.isActive
    );
}

/**
 * Retrieve relationships involving a specific product.
 */
export async function getProductRelationships(
    productId: number
): Promise<ProductRelationship[]> {

    if (!Number.isInteger(productId) || productId <= 0) {
        throw new Error("A valid product ID is required.");
    }

    const response = await api.get<ProductRelationship[]>(
        `/api/product-relationships/product/${productId}`
    );

    if (!Array.isArray(response.data)) {
        throw new Error(
            "Invalid product relationships response from server."
        );
    }

    return response.data.filter(
        relationship => relationship.isActive
    );
}

/**
 * Create a parent-child packaging relationship.
 */
export async function createProductRelationship(
    data: CreateProductRelationshipRequest
): Promise<ProductRelationship> {

    if (
        !Number.isInteger(data.parentProductId) ||
        data.parentProductId <= 0
    ) {
        throw new Error("A valid parent product is required.");
    }

    if (
        !Number.isInteger(data.childProductId) ||
        data.childProductId <= 0
    ) {
        throw new Error("A valid child product is required.");
    }

    if (data.parentProductId === data.childProductId) {
        throw new Error(
            "A product cannot be related to itself."
        );
    }

    if (
        !Number.isInteger(data.unitsPerParent) ||
        data.unitsPerParent <= 0
    ) {
        throw new Error(
            "Units per parent must be greater than zero."
        );
    }

    const response = await api.post<ProductRelationship>(
        "/api/product-relationships",
        data
    );

    return response.data;
}