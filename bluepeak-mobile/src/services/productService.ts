import api from "./api";
import {
  getLocalProducts,
  syncProductsFromServer,
} from "./localDatabase";

export type StockType = "SingleUnit" | "Pack";

export interface Product {
  productId: number;
  productCode: string;
  productName: string;
  barcode?: string;

  sellingPrice: number;
  sellingPricePerPack: number | null;
  costPrice: number | null;
  profit: number | null;

  stockType: StockType;
  unitsPerPack: number;

  quantityInStock: number;
  availableQuantity: number;

  // Shared stock ownership
  stockProductId: number;
  stockQuantityInStock: number;

  packsInStock: number;
  looseUnitsInStock: number;

  isActive?: boolean;
  imageUrl?: string | null;
}

export interface CreatedProductResponse {
  productId?: number;
  ProductId?: number;
  id?: number;
  product?: CreatedProductResponse;
  data?: CreatedProductResponse;
  [key: string]: any;
}

/**
 * Extract the generated product ID from different possible
 * API response structures.
 */
export function extractCreatedProductId(
  responseData: any
): number | null {
  let current = responseData;

  for (let i = 0; i < 5 && current; i++) {
    const id =
      current.productId ??
      current.ProductId ??
      current.id;

    if (id !== undefined && id !== null) {
      const parsed = Number(id);

      return Number.isInteger(parsed) && parsed > 0
        ? parsed
        : null;
    }

    current = current.product ?? current.data;
  }

  return null;
}

/**
 * Create a product using multipart/form-data.
 */
export async function createProduct(
  formData: FormData
): Promise<CreatedProductResponse> {
  const response = await api.post<CreatedProductResponse>(
    "/Product",
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    }
  );

  return response.data;
}

/**
 * Create a product and return its generated database ID.
 */
export async function createProductAndGetId(
  formData: FormData
): Promise<number> {
  const response = await createProduct(formData);

  const productId = extractCreatedProductId(response);

  if (!productId) {
    throw new Error(
      "Product was submitted, but the server response did not contain a valid product ID."
    );
  }

  return productId;
}

function normaliseProducts(products: Product[]): Product[] {
  return products.map((product) => {
    const quantity = Number(
      product.stockQuantityInStock ??
        product.quantityInStock ??
        0
    );

    return {
      ...product,

      stockProductId: Number(
        product.stockProductId ?? product.productId
      ),

      stockQuantityInStock: quantity,
      quantityInStock: quantity,

      // Calculated server availability includes convertible parent stock.
      availableQuantity: Number(
        product.availableQuantity ?? quantity
      ),

      sellingPrice: Number(product.sellingPrice) || 0,
      sellingPricePerPack:
        product.sellingPricePerPack === null ||
        product.sellingPricePerPack === undefined
          ? null
          : Number(product.sellingPricePerPack),

      costPrice:
        product.costPrice === null ||
        product.costPrice === undefined
          ? null
          : Number(product.costPrice),

      profit:
        product.profit === null ||
        product.profit === undefined
          ? null
          : Number(product.profit),

      unitsPerPack: Number(product.unitsPerPack) || 0,
      packsInStock: Number(product.packsInStock) || 0,
      looseUnitsInStock: Number(product.looseUnitsInStock) || 0,

      isActive:
        product.isActive === undefined ||
        product.isActive === null
          ? true
          : Boolean(product.isActive),
    };
  });
}

/**
 * Fetch authoritative products from the server.
 * SQLite synchronisation is best-effort.
 */
export async function getProductsFromServer(): Promise<Product[]> {
  const response = await api.get<Product[]>("/Product");

  if (!Array.isArray(response.data)) {
    throw new Error("Invalid products response from server.");
  }

  const products = normaliseProducts(
    response.data.filter(
      (product) => product.isActive !== false
    )
  );

  await syncProductsFromServer(products);

  return products;
}

/**
 * Get products with offline SQLite fallback.
 */
export async function getProducts(): Promise<Product[]> {
  try {
    return await getProductsFromServer();
  } catch (error) {
    console.warn(
      "Could not synchronise products. Using local cache.",
      error
    );

    const localProducts = await getLocalProducts();

    if (localProducts.length === 0) {
      throw new Error(
        "No internet connection and no products are cached on this device."
      );
    }

    return normaliseProducts(localProducts as Product[]);
  }
}

export async function searchProducts(
  query: string
): Promise<Product[]> {
  const response = await api.get<Product[]>("/Product/search", {
    params: { q: query },
  });

  if (!Array.isArray(response.data)) {
    throw new Error("Invalid product search response.");
  }

  return normaliseProducts(
    response.data.filter(
      (product) => product.isActive !== false
    )
  );
}

export async function getProduct(
  productId: number
): Promise<Product> {
  const response = await api.get<Product>(
    `/Product/${productId}`
  );

  return normaliseProducts([response.data])[0];
}

export async function addStock(
  productId: number,
  quantity: number,
  reason?: string,
  looseUnits: number = 0
): Promise<Product> {
  const response = await api.post<Product>(
    `/Product/${productId}/stock/add`,
    {
      quantity,
      looseUnits,
      reason,
    }
  );

  const data =
    (response.data as any)?.product ?? response.data;

  return normaliseProducts([data])[0];
}

export async function removeStock(
  productId: number,
  quantity: number,
  reason?: string
): Promise<Product> {
  const response = await api.post<Product>(
    `/Product/${productId}/stock/remove`,
    { quantity, reason }
  );

  const data =
    (response.data as any)?.product ?? response.data;

  return normaliseProducts([data])[0];
}