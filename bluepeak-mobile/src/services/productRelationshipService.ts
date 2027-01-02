import api from "./api";
import {
    syncProductRelationshipsLocally,
    getLocalProductRelationships,
    getLocalProducts,
} from "./localDatabase";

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
    try {
        const response = await api.get<ProductRelationship[]>(
            "/product-relationships"
        );

        if (!Array.isArray(response.data)) {
            throw new Error(
                "Invalid product relationships response from server."
            );
        }

        const relationships = response.data.filter(
            relationship => relationship.isActive
        );

        await syncProductRelationshipsLocally(relationships);

        return relationships;
    } catch (error) {
        console.warn(
            "Could not refresh product relationships. Using local cache.",
            error
        );

        const [relationships, products] = await Promise.all([
    getLocalProductRelationships(),
    getLocalProducts(),
]);

return relationships
    .map((relationship): ProductRelationship | null => {
        const parent = products.find(
            product => product.productId === relationship.parentProductId
        );

        const child = products.find(
            product => product.productId === relationship.childProductId
        );

        if (!parent || !child) {
            return null;
        }

        return {
            productRelationshipId: relationship.productRelationshipId,

            parentProductId: parent.productId,
            parentProductCode: parent.productCode,
            parentProductName: parent.productName,

            childProductId: child.productId,
            childProductCode: child.productCode,
            childProductName: child.productName,

            unitsPerParent: relationship.unitsPerParent,

            parentSellingPrice: parent.sellingPrice,
            childSellingPrice: child.sellingPrice,

            parentQuantityInStock: parent.quantityInStock,
            childQuantityInStock: child.quantityInStock,

            isActive: relationship.isActive,
        };
    })
    .filter(
        (relationship): relationship is ProductRelationship =>
            relationship !== null
    );
    }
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