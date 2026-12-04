import api from "./api";

/**
 * Parent-child product relationship returned by the API.
 *
 * Example:
 * Parent: Coke Pack
 * Child: Coke Individual Bottle
 * UnitsPerParent: 12
 */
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

/**
 * Data required to create a parent-child relationship.
 */
export interface CreateProductRelationshipRequest {
  parentProductId: number;
  childProductId: number;
  unitsPerParent: number;
}

/**
 * Retrieve active relationships involving a product.
 *
 * This can return:
 * - A relationship where the product is the parent.
 * - A relationship where the product is the child.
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
    (relationship) => relationship.isActive
  );
}

/**
 * Create a parent-child product relationship.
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
    {
      parentProductId: data.parentProductId,
      childProductId: data.childProductId,
      unitsPerParent: data.unitsPerParent,
    }
  );

  return response.data;
}