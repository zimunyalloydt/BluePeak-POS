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

// ============================================
// PRODUCT RELATIONSHIP TYPES
// ============================================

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
  validateConversion(data);

  const response = await api.post<StockConversion>(
    "/stock-conversions/break",
    data
  );

  return response.data;
}

export async function buildStock(
  data: CreateStockConversion
): Promise<StockConversion> {
  validateConversion(data);

  const response = await api.post<StockConversion>(
    "/stock-conversions/build",
    data
  );

  return response.data;
}

function validateConversion(data: CreateStockConversion): void {
  if (!Number.isInteger(data.parentProductId) || data.parentProductId <= 0) {
    throw new Error("A valid parent product ID is required.");
  }

  if (!Number.isInteger(data.childProductId) || data.childProductId <= 0) {
    throw new Error("A valid child product ID is required.");
  }

  if (data.parentProductId === data.childProductId) {
    throw new Error("Parent and child products must be different.");
  }

  if (
    !Number.isInteger(data.parentQuantity) ||
    data.parentQuantity <= 0
  ) {
    throw new Error("Parent quantity must be a positive whole number.");
  }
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

/**
 * Create a relationship between two newly created products.
 *
 * Parent = Pack / Box
 * Child = Individual Single Unit
 *
 * Example:
 * Parent: Coca Cola Carton
 * Child: Coca Cola Bottle
 * Units per parent: 12
 */
export async function createProductRelationship(
  data: CreateProductRelationship
): Promise<ProductRelationship> {

  if (
    !Number.isInteger(data.parentProductId) ||
    data.parentProductId <= 0
  ) {
    throw new Error("A valid parent product ID is required.");
  }

  if (
    !Number.isInteger(data.childProductId) ||
    data.childProductId <= 0
  ) {
    throw new Error("A valid child product ID is required.");
  }

  if (data.parentProductId === data.childProductId) {
    throw new Error("Parent and child products cannot be the same.");
  }

  if (
    !Number.isInteger(data.unitsPerParent) ||
    data.unitsPerParent <= 0
  ) {
    throw new Error("Units per pack must be a positive whole number.");
  }

  const response = await api.post<ProductRelationship>(
    "/product-relationships",
    {
      parentProductId: data.parentProductId,
      childProductId: data.childProductId,
      unitsPerParent: data.unitsPerParent,
    }
  );

  return response.data;
}

/**
 * Retrieve relationships associated with a product.
 */
export async function getProductRelationships(
  productId: number
): Promise<ProductRelationship[]> {

  if (!Number.isInteger(productId) || productId <= 0) {
    throw new Error("A valid product ID is required.");
  }

  const response = await api.get<ProductRelationship[]>(
    `/product-relationships/product/${productId}`
  );

  return response.data;
}
