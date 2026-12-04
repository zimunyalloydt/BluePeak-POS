import api from "./api";
import {
  getLocalProducts,
  syncProductsFromServer,
} from "./localDatabase";

export interface Product {
  productId: number;
  productCode: string;
  productName: string;
  barcode?: string;

  sellingPrice: number;
  sellingPricePerPack: number | null;
  costPrice: number | null;
  profit: number | null;

  stockType: "SingleUnit" | "Pack";
  unitsPerPack: number;

  quantityInStock: number;
  packsInStock: number;
  looseUnitsInStock: number;

  isActive?: boolean;
  imageUrl?: string | null;
}

/**
 * Normalise products received from the API.
 * The backend can return null pack quantities for SingleUnit products.
 */
function normaliseProducts(products: Product[]): Product[] {
  return products.map((product) => ({
    ...product,
    packsInStock: product.packsInStock ?? 0,
    looseUnitsInStock: product.looseUnitsInStock ?? 0,
    isActive: product.isActive ?? true,
  }));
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

  const products = normaliseProducts(response.data);

  try {
    await syncProductsFromServer(products);
  } catch (error) {
    console.warn("Product cache synchronisation failed:", error);
  }

  return products;
}

/**
 * Get products with offline SQLite fallback.
 */
export async function getProducts(): Promise<Product[]> {
  try {
    return await getProductsFromServer();
  } catch (error) {
    console.warn("Could not synchronise products. Using local cache.", error);

    const localProducts = await getLocalProducts();

    if (localProducts.length === 0) {
      throw new Error(
        "No internet connection and no products are cached on this device."
      );
    }

    return localProducts;
  }
}

export async function searchProducts(query: string): Promise<Product[]> {
  const response = await api.get<Product[]>("/Product/search", {
    params: { q: query },
  });

  return normaliseProducts(response.data);
}

export async function getProduct(productId: number): Promise<Product> {
  const response = await api.get<Product>(`/Product/${productId}`);

  return normaliseProducts([response.data])[0];
}

export async function addStock(
  productId: number,
  quantity: number,
  reason?: string
): Promise<Product> {
  const response = await api.post<Product>(`/Product/${productId}/stock/add`, {
    quantity,
    reason,
  });

  return normaliseProducts([response.data])[0];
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

  return normaliseProducts([response.data])[0];
}