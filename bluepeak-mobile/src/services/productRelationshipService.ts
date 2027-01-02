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

    parentSellingPrice: number;
    childSellingPrice: number;

    parentQuantityInStock: number;
    childQuantityInStock: number;

    isActive: boolean;
}

export interface CreateProductRelationshipRequest {
    parentProductId: number;
    childProductId: number;
    unitsPerParent: number;
}

export async function getAllProductRelationships():
Promise<ProductRelationship[]> {
    const response = await api.get<ProductRelationship[]>(
        "/product-relationships"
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

export async function getProductRelationships(
    productId: number
): Promise<ProductRelationship[]> {
    if (!Number.isInteger(productId) || productId <= 0) {
        throw new Error("A valid product ID is required.");
    }

    const response = await api.get<ProductRelationship[]>(
        `/product-relationships/product/${productId}`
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
        "/product-relationships",
        data
    );

    return response.data;
}