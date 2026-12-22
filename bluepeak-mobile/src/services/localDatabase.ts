import * as SQLite from "expo-sqlite";

const DEFAULT_DB_NAME = "bluepeak.db";

type OrganisationDatabase = {
    databaseName: string;
    databasePromise: Promise<SQLite.SQLiteDatabase>;
};

const organisationDatabases = new Map<number, OrganisationDatabase>();

let activeOrganisationId: number | null = null;

/**
 * Select the database belonging to an organisation.
 *
 * Existing organisation 1 data remains in bluepeak.db.
 * Other organisations use separate database files.
 *
 * Connections are retained when switching organisations so
 * an in-progress operation cannot accidentally close another
 * organisation's database connection.
 */
export async function setActiveOrganisation(
    organisationId: number
): Promise<void> {
    if (
        !Number.isInteger(organisationId) ||
        organisationId < 1
    ) {
        throw new Error("Invalid organisation ID.");
    }

    activeOrganisationId = organisationId;

    console.log(
        `Selected local database for organisation ${organisationId}.`
    );
}

/**
 * Return the currently selected organisation ID.
 */
export function getActiveOrganisationId(): number | null {
    return activeOrganisationId;
}

/**
 * Open or reuse the SQLite connection for the active organisation.
 */
export function getDatabase(
    requestedOrganisationId?: number
): Promise<SQLite.SQLiteDatabase> {
    const organisationId =
        requestedOrganisationId ?? activeOrganisationId;

    if (
        organisationId === null ||
        organisationId === undefined ||
        !Number.isInteger(organisationId) ||
        organisationId < 1
    ) {
        throw new Error(
            "No valid organisation database selected. Authenticate first."
        );
    }

    let entry = organisationDatabases.get(organisationId);

    if (!entry) {
        const databaseName =
            organisationId === 1
                ? DEFAULT_DB_NAME
                : `bluepeak_org_${organisationId}.db`;

        entry = {
            databaseName,
            databasePromise: SQLite.openDatabaseAsync(databaseName),
        };

        organisationDatabases.set(organisationId, entry);

        console.log(
            `Opening ${databaseName} for organisation ${organisationId}.`
        );

        // Allow a failed connection attempt to be retried.
        void entry.databasePromise.catch(() => {
            if (organisationDatabases.get(organisationId) === entry) {
                organisationDatabases.delete(organisationId);
            }
        });
    }

    return entry.databasePromise;
}

export async function initializeLocalDatabase(): Promise<void> {
    const db = await getDatabase();

    // ---------------------------------------------------------
    // CREATE TABLES
    // ---------------------------------------------------------
    await db.execAsync(`
        PRAGMA journal_mode = WAL;

        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY NOT NULL,
            productCode TEXT,
            productName TEXT NOT NULL,
            sellingPrice REAL NOT NULL DEFAULT 0,
            sellingPricePerPack REAL,
            costPrice REAL DEFAULT NULL,
            stockType TEXT NOT NULL DEFAULT 'SingleUnit',
            unitsPerPack INTEGER NOT NULL DEFAULT 1,
            quantityInStock REAL NOT NULL DEFAULT 0,
            imageUrl TEXT,
            isActive INTEGER NOT NULL DEFAULT 1,
            updatedAt TEXT
        );

        CREATE TABLE IF NOT EXISTS sales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            localSaleId TEXT NOT NULL UNIQUE,
            receiptToken TEXT,
            serverSaleId INTEGER,
            userId INTEGER NOT NULL,
            paymentMethod TEXT NOT NULL,
            amountPaid REAL NOT NULL DEFAULT 0,
            customerName TEXT,
            subtotal REAL NOT NULL DEFAULT 0,
            vat REAL NOT NULL DEFAULT 0,
            total REAL NOT NULL DEFAULT 0,
            changeGiven REAL NOT NULL DEFAULT 0,
            profit REAL NOT NULL DEFAULT 0,
            createdAt TEXT NOT NULL,
            syncStatus TEXT NOT NULL DEFAULT 'pending'
        );

      CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    localSaleId TEXT NOT NULL,
    productId INTEGER NOT NULL,
    stockProductIdAtSale INTEGER,
    productName TEXT NOT NULL,
    quantity REAL NOT NULL,
    unitPrice REAL NOT NULL,
    costPrice REAL NOT NULL,
    total REAL NOT NULL DEFAULT 0,
    saleUnitType TEXT NOT NULL DEFAULT 'SingleUnit',
    unitsPerPackAtSale INTEGER NOT NULL DEFAULT 1,
    stockQuantity REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (localSaleId)
        REFERENCES sales(localSaleId)
        ON DELETE CASCADE
);

        CREATE TABLE IF NOT EXISTS sync_queue (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            localSaleId TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'pending',
            attempts INTEGER NOT NULL DEFAULT 0,
            lastAttemptAt TEXT,
            errorMessage TEXT,
            createdAt TEXT NOT NULL,
            FOREIGN KEY (localSaleId)
                REFERENCES sales(localSaleId)
                ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_sales_sync_status
            ON sales(syncStatus);

        CREATE INDEX IF NOT EXISTS idx_sync_queue_status
            ON sync_queue(status);

        CREATE INDEX IF NOT EXISTS idx_sale_items_local_sale
            ON sale_items(localSaleId);
    `);

    // ---------------------------------------------------------
    // DATABASE MIGRATIONS — SALES
    // ---------------------------------------------------------

    // Read the sales columns after creating the table.
    const salesColumns = await db.getAllAsync<{ name: string }>(
        "PRAGMA table_info(sales);"
    );

    const hasChangeGiven = salesColumns.some(
        (column) => column.name === "changeGiven"
    );

    if (!hasChangeGiven) {
        await db.execAsync(`
            ALTER TABLE sales
            ADD COLUMN changeGiven REAL NOT NULL DEFAULT 0;
        `);

        console.log("🛠️ Database migration: added sales.changeGiven");
    }

    // Read the columns again because the schema might have changed.
    const updatedSalesColumns = await db.getAllAsync<{ name: string }>(
        "PRAGMA table_info(sales);"
    );

    const hasReceiptToken = updatedSalesColumns.some(
        (column) => column.name === "receiptToken"
    );

    if (!hasReceiptToken) {
        await db.execAsync(`
            ALTER TABLE sales
            ADD COLUMN receiptToken TEXT;
        `);

        console.log("🛠️ Database migration: added sales.receiptToken");
    }

    // ---------------------------------------------------------
    // DATABASE MIGRATIONS — SALE ITEMS
    // ---------------------------------------------------------

    const saleItemsColumns = await db.getAllAsync<{ name: string }>(
        "PRAGMA table_info(sale_items);"
    );

    const hasSaleItemTotal = saleItemsColumns.some(
        (column) => column.name === "total"
    );

    if (!hasSaleItemTotal) {
        await db.execAsync(`
            ALTER TABLE sale_items
            ADD COLUMN total REAL NOT NULL DEFAULT 0;
        `);

        console.log("🛠️ Database migration: added sale_items.total");
    }

    const updatedSaleItemsColumns = await db.getAllAsync<{
        name: string;
    }>("PRAGMA table_info(sale_items);");

    const hasStockProductIdAtSale = updatedSaleItemsColumns.some(
        (column) => column.name === "stockProductIdAtSale"
    );

    if (!hasStockProductIdAtSale) {
        await db.execAsync(`
            ALTER TABLE sale_items
            ADD COLUMN stockProductIdAtSale INTEGER;
        `);

        console.log(
            "Migration: added sale_items.stockProductIdAtSale"
        );
    }

    const hasSaleUnitType = updatedSaleItemsColumns.some(
        (column) => column.name === "saleUnitType"
    );

    if (!hasSaleUnitType) {
        await db.execAsync(`
            ALTER TABLE sale_items
            ADD COLUMN saleUnitType TEXT NOT NULL DEFAULT 'SingleUnit';
        `);
    }

    const hasUnitsPerPackAtSale = updatedSaleItemsColumns.some(
        (column) => column.name === "unitsPerPackAtSale"
    );

    if (!hasUnitsPerPackAtSale) {
        await db.execAsync(`
            ALTER TABLE sale_items
            ADD COLUMN unitsPerPackAtSale INTEGER NOT NULL DEFAULT 1;
        `);
    }

    const hasStockQuantity = updatedSaleItemsColumns.some(
        (column) => column.name === "stockQuantity"
    );

    if (!hasStockQuantity) {
        await db.execAsync(`
            ALTER TABLE sale_items
            ADD COLUMN stockQuantity REAL NOT NULL DEFAULT 0;
        `);
    }

    // Existing sales were all recorded as individual units.
// Preserve their original stock quantities.
await db.execAsync(`
    UPDATE sale_items
    SET stockQuantity = quantity
    WHERE stockQuantity = 0;
`);

    // ---------------------------------------------------------
    // DATABASE MIGRATIONS — PRODUCTS (pack conversion)
    // ---------------------------------------------------------

    const productColumns = await db.getAllAsync<{
        name: string;
    }>("PRAGMA table_info(products);");

    const hasSellingPricePerPack = productColumns.some(
        (column) => column.name === "sellingPricePerPack"
    );

    if (!hasSellingPricePerPack) {
        await db.execAsync(`
            ALTER TABLE products
            ADD COLUMN sellingPricePerPack REAL;
        `);

        console.log(
            "🛠️ Database migration: added products.sellingPricePerPack"
        );
    }

    const hasStockType = productColumns.some(
        (column) => column.name === "stockType"
    );

    if (!hasStockType) {
        await db.execAsync(`
            ALTER TABLE products
            ADD COLUMN stockType TEXT NOT NULL DEFAULT 'SingleUnit';
        `);

        console.log(
            "🛠️ Database migration: added products.stockType"
        );
    }

    const hasUnitsPerPack = productColumns.some(
        (column) => column.name === "unitsPerPack"
    );

    // ---------------------------------------------------------
// DATABASE MIGRATION — ALLOW NULL PRODUCT COST PRICE
// ---------------------------------------------------------

const currentProductColumns = await db.getAllAsync<{
    name: string;
    notnull: number;
}>("PRAGMA table_info(products);");

const costPriceColumn = currentProductColumns.find(
    (column) => column.name === "costPrice"
);

if (costPriceColumn?.notnull === 1) {
    console.log(
        "🛠️ Migrating products.costPrice to allow NULL..."
    );

    await db.execAsync(`
        BEGIN TRANSACTION;

        CREATE TABLE products_new (
            id INTEGER PRIMARY KEY NOT NULL,
            stockProductId INTEGER,
            productCode TEXT,
            productName TEXT NOT NULL,
            
            sellingPrice REAL NOT NULL DEFAULT 0,
            sellingPricePerPack REAL,
            costPrice REAL DEFAULT NULL,
            stockType TEXT NOT NULL DEFAULT 'SingleUnit',
            unitsPerPack INTEGER NOT NULL DEFAULT 1,
            quantityInStock REAL NOT NULL DEFAULT 0,
            imageUrl TEXT,
            isActive INTEGER NOT NULL DEFAULT 1,
            updatedAt TEXT
        );

        INSERT INTO products_new (
            id,
            stockProductId,
            productCode,
            productName,
            sellingPrice,
            sellingPricePerPack,
            costPrice,
            stockType,
            unitsPerPack,
            quantityInStock,
            imageUrl,
            isActive,
            updatedAt
        )
        SELECT
            id,
            stockProductId,
            productCode,
            productName,
            sellingPrice,
            sellingPricePerPack,
            costPrice,
            stockType,
            unitsPerPack,
            quantityInStock,
            imageUrl,
            isActive,
            updatedAt
        FROM products;

        DROP TABLE products;

        ALTER TABLE products_new RENAME TO products;

        COMMIT;
    `);

    console.log(
        "✅ Migration complete: products.costPrice now accepts NULL."
    );
}

if (!hasUnitsPerPack) {
    await db.execAsync(`
        ALTER TABLE products
        ADD COLUMN unitsPerPack INTEGER NOT NULL DEFAULT 1;
    `);

    console.log(
        "🛠️ Database migration: added products.unitsPerPack"
    );
}

const updatedProductColumns = await db.getAllAsync<{
    name: string;
}>("PRAGMA table_info(products);");

const hasStockProductId = updatedProductColumns.some(
    (column) => column.name === "stockProductId"
);

if (!hasStockProductId) {
    await db.execAsync(`
        ALTER TABLE products
        ADD COLUMN stockProductId INTEGER;
    `);

    console.log(
        "🛠️ Database migration: added products.stockProductId"
    );
}

console.log("✅ BluePeak local database initialized");

}


export async function saveProductsLocally(
    products: {
        productId: number;
        productCode: string;
        productName: string;
        sellingPrice: number;
        costPrice: number | null;
        quantityInStock?: number;
        stockProductId?: number;
        stockQuantityInStock?: number;
        imageUrl?: string | null;
        isActive?: boolean;
        sellingPricePerPack?: number | null;
        stockType?: string;
        unitsPerPack?: number;
    }[]
): Promise<void> {
    const db = await getDatabase();

    await db.withTransactionAsync(async () => {
        for (const product of products) {
            const stockProductId =
                product.stockProductId ?? product.productId;

            const serverStock = Number(
                product.stockQuantityInStock ??
                product.quantityInStock ??
                0
            );

            const pendingStock = await db.getFirstAsync<{
                reservedQuantity: number;
            }>(
                `
                SELECT COALESCE(SUM(
                    CASE
                        WHEN si.stockQuantity > 0
                            THEN si.stockQuantity
                        ELSE si.quantity *
                             COALESCE(si.unitsPerPackAtSale, 1)
                    END
                ), 0) AS reservedQuantity
                FROM sale_items si
                INNER JOIN sync_queue q
                    ON q.localSaleId = si.localSaleId
                WHERE
                    COALESCE(
                        si.stockProductIdAtSale,
                        si.productId
                    ) = ?
                    AND q.status IN (
                        'pending',
                        'failed',
                        'syncing'
                    )
                `,
                stockProductId
            );

            const reservedQuantity = Number(
                pendingStock?.reservedQuantity ?? 0
            );

            const localAvailableStock = Math.max(
                0,
                serverStock - reservedQuantity
            );

            await db.runAsync(
                `
                INSERT INTO products (
    id,
    stockProductId,
    productCode,
    productName,
    sellingPrice,
    sellingPricePerPack,
    costPrice,
    stockType,
    unitsPerPack,
    quantityInStock,
    imageUrl,
    isActive,
    updatedAt
)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    productCode = excluded.productCode,
                    productName = excluded.productName,
                    sellingPrice = excluded.sellingPrice,
                    sellingPricePerPack = excluded.sellingPricePerPack,
                    costPrice = excluded.costPrice,
                    stockProductId = excluded.stockProductId,
                    stockType = excluded.stockType,
                    unitsPerPack = excluded.unitsPerPack,
                    quantityInStock = excluded.quantityInStock,
                    imageUrl = excluded.imageUrl,
                    isActive = excluded.isActive,
                    updatedAt = excluded.updatedAt
                `,
                product.productId,
                stockProductId,
                product.productCode,
                product.productName,
                product.sellingPrice,
                product.sellingPricePerPack ?? null,
                product.costPrice ?? null,
                product.stockType ?? "SingleUnit",
                product.unitsPerPack ?? 1,
                localAvailableStock,
                product.imageUrl ?? null,
                product.isActive === false ? 0 : 1,
                new Date().toISOString()
            );
        }
    });

    console.log(`Cached ${products.length} products locally`);
}

export async function syncProductsFromServer(
    products: {
        productId: number;
        productCode: string;
        
        productName: string;
        sellingPrice: number;
        costPrice: number | null;
        quantityInStock?: number;
        stockProductId?: number;
stockQuantityInStock?: number;
        imageUrl?: string | null;
        isActive?: boolean;
        sellingPricePerPack?: number | null;
        stockType?: string;
        unitsPerPack?: number;
    }[]
): Promise<void> {

    const db = await getDatabase();

    await db.withTransactionAsync(async () => {

        const localProducts = await db.getAllAsync<{
            id: number;
        }>("SELECT id FROM products");

        const serverProductIds = new Set(
            products.map(product => product.productId)
        );

        for (const localProduct of localProducts) {

            if (!serverProductIds.has(localProduct.id)) {

                await db.runAsync(
                    `
                    UPDATE products
                    SET isActive = 0,
                        updatedAt = ?
                    WHERE id = ?
                    `,
                    new Date().toISOString(),
                    localProduct.id
                );

                console.log(
                    `Product marked inactive: ${localProduct.id}`
                );
            }
        }
    });

    await saveProductsLocally(products);

    console.log(
        `Product synchronisation complete. Server products: ${products.length}`
    );
}

export async function getLocalProducts() {
    const db = await getDatabase();

    const products = await db.getAllAsync<{
        productId: number;
        productCode: string;
        productName: string;
        sellingPrice: number;
        costPrice: number | null;
        quantityInStock: number;
        imageUrl: string | null;
        isActive: number;
        sellingPricePerPack: number | null;
        stockType: "SingleUnit" | "Pack";
        unitsPerPack: number;
    }>(
        `
        SELECT
            id AS productId,
            productCode,
            productName,
            sellingPrice,
            sellingPricePerPack,
            costPrice,
            stockType,
            unitsPerPack,
            quantityInStock,
            imageUrl,
            isActive
        FROM products
        WHERE isActive = 1
        ORDER BY productName ASC
        `
    );

 return products.map((product) => {
    const unitsPerPack = Math.max(
        1,
        Number(product.unitsPerPack) || 1
    );

    const quantityInStock = Number(
        product.quantityInStock
    ) || 0;

    const isPack = product.stockType === "Pack";

    return {
        ...product,

        profit:
            product.costPrice === null
                ? null
                : Number(product.sellingPrice) -
                  Number(product.costPrice),

        isActive: product.isActive === 1,

        packsInStock: isPack
            ? Math.floor(quantityInStock / unitsPerPack)
            : 0,

        looseUnitsInStock: isPack
            ? quantityInStock % unitsPerPack
            : quantityInStock,
    };
});
}

export async function getLocalSale(
    localSaleId: string
): Promise<LocalSale | null> {
    const db = await getDatabase();

    const sale = await db.getFirstAsync<{
        localSaleId: string;
        serverSaleId: number | null;
        userId: number;
        paymentMethod: string;
        amountPaid: number;
        stockProductIdAtSale: number;
        customerName: string | null;
        subtotal: number;
        vat: number;
        total: number;
        changeGiven: number;
        profit: number;
        createdAt: string;
        syncStatus: string;
    }>(
        `
        SELECT
            localSaleId,
            serverSaleId,
            userId,
            paymentMethod,
            stockProductIdAtSale,
            amountPaid,
            customerName,
            subtotal,
            vat,
            total,
            changeGiven,
            profit,
            createdAt,
            syncStatus
        FROM sales
        WHERE localSaleId = ?
        LIMIT 1
        `,
        localSaleId
    );

    if (!sale) {
        return null;
    }

 const items = await db.getAllAsync<LocalSaleItem>(
    `
    SELECT
        productId,
        productName,
        quantity,
        unitPrice,
        costPrice,
        total,
        saleUnitType,
        unitsPerPackAtSale,
        stockQuantity
    FROM sale_items
    WHERE localSaleId = ?
    ORDER BY id ASC
    `,
    localSaleId
);
    

    return {
        localSaleId: sale.localSaleId,
        serverSaleId: sale.serverSaleId,
        userId: sale.userId,
        paymentMethod: sale.paymentMethod,
        amountPaid: sale.amountPaid,
        customerName: sale.customerName,
        subtotal: sale.subtotal,
        vat: sale.vat,
        
        total: sale.total,
        changeGiven: sale.changeGiven,
        profit: sale.profit,
        createdAt: sale.createdAt,
        syncStatus: sale.syncStatus as LocalSale["syncStatus"],
        items,
    };
}

export async function getPendingSales(): Promise<LocalSale[]> {
    const db = await getDatabase();

    const sales = await db.getAllAsync<{
        localSaleId: string;
    }>(
        `
        SELECT localSaleId
        FROM sales
        WHERE syncStatus IN ('pending', 'failed')
        ORDER BY createdAt ASC
        `
    );

    const result: LocalSale[] = [];

    for (const sale of sales) {
        const localSale = await getLocalSale(
            sale.localSaleId
        );

        if (localSale) {
            result.push(localSale);
        }
    }

    return result;
}

export type LocalSaleItem = {
    productId: number;
    productName: string;
    quantity: number;
    unitPrice: number;
    costPrice: number | null;
    total: number;
    stockProductIdAtSale: number;

    saleUnitType: "SingleUnit" | "Pack";
    unitsPerPackAtSale: number;
    stockQuantity: number;
};

export type LocalSale = {
    localSaleId: string;
    serverSaleId?: number | null;
    userId: number;
    paymentMethod: string;
    amountPaid: number;
    customerName?: string | null;
    subtotal: number;
    vat: number;
    total: number;
    changeGiven: number;
    profit: number;
    createdAt: string;
    syncStatus: "pending" | "syncing" | "synced" | "failed" | "rejected";
    items: LocalSaleItem[];
};

export type SaveLocalSaleInput = {
    localSaleId: string;
    userId: number;
    paymentMethod: string;
    amountPaid: number;
    customerName?: string | null;
    receiptToken?: string | null;
    subtotal: number;
    vat: number;
    total: number;
    changeGiven: number;
    profit: number;
    createdAt: string;
    items: LocalSaleItem[];
};

export async function markSaleSyncing(
    localSaleId: string
): Promise<void> {
    const db = await getDatabase();

    await db.runAsync(
        `
        UPDATE sales
        SET syncStatus = 'syncing'
        WHERE localSaleId = ?
        `,
        localSaleId
    );

    await db.runAsync(
        `
        UPDATE sync_queue
        SET
            status = 'syncing',
            attempts = attempts + 1,
            lastAttemptAt = ?
        WHERE localSaleId = ?
        `,
        new Date().toISOString(),
        localSaleId
    );
}

export async function markSaleSynced(
    localSaleId: string,
    serverSaleId: number,
    organisationId?: number
): Promise<void> {
    const db = await getDatabase(organisationId);

    await db.withTransactionAsync(async () => {
        await db.runAsync(
            `
            UPDATE sales
            SET
                serverSaleId = ?,
                syncStatus = 'synced'
            WHERE localSaleId = ?
            `,
            serverSaleId,
            localSaleId
        );

        await db.runAsync(
            `
            UPDATE sync_queue
            SET status = 'synced'
            WHERE localSaleId = ?
            `,
            localSaleId
        );
    });

    console.log(
        `☁️ Sale synced: ${localSaleId} → #${serverSaleId}`
    );
}

export async function markSaleSyncFailed(
    localSaleId: string,
    errorMessage: string,
    organisationId?: number
): Promise<void> {
    const db = await getDatabase(organisationId);

    await db.withTransactionAsync(async () => {
        await db.runAsync(
            `
            UPDATE sales
            SET syncStatus = 'failed'
            WHERE localSaleId = ?
            `,
            localSaleId
        );

        await db.runAsync(
            `
            UPDATE sync_queue
            SET
                status = 'failed',
                errorMessage = ?
            WHERE localSaleId = ?
            `,
            errorMessage,
            localSaleId
        );
    });

    console.warn(
        `⚠️ Sale sync failed: ${localSaleId}`,
        errorMessage
    );
}

export async function saveLocalSale(
    sale: SaveLocalSaleInput
): Promise<void> {
    const db = await getDatabase();

    await db.withTransactionAsync(async () => {

        // 1. Group stock requirements by shared stock owner.
        const stockRequirements = new Map<number, {
            quantity: number;
            productName: string;
        }>();

        for (const item of sale.items) {
            const stockProductId =
                item.stockProductIdAtSale || item.productId;

            const existing =
                stockRequirements.get(stockProductId);

            stockRequirements.set(stockProductId, {
                quantity:
                    (existing?.quantity ?? 0) +
                    item.stockQuantity,
                productName:
                    existing?.productName ?? item.productName,
            });
        }

        // 2. Validate combined stock requirements.
        for (const [stockProductId, requirement]
            of stockRequirements) {

            const product = await db.getFirstAsync<{
                quantityInStock: number;
            }>(
                `
                SELECT quantityInStock
                FROM products
                WHERE id = ?
                `,
                stockProductId
            );

            const availableStock = Number(
                product?.quantityInStock ?? 0
            );

            if (availableStock < requirement.quantity) {
                throw new Error(
                    `Insufficient shared stock for ${requirement.productName}. ` +
                    `Available: ${availableStock}; ` +
                    `required: ${requirement.quantity}.`
                );
            }
        }

        // 3. Save sale header.
        await db.runAsync(
            `
            INSERT INTO sales (
                localSaleId,
                receiptToken,
                userId,
                paymentMethod,
                amountPaid,
                customerName,
                subtotal,
                vat,
                total,
                changeGiven,
                profit,
                createdAt,
                syncStatus
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
            sale.localSaleId,
            sale.receiptToken ?? null,
            sale.userId,
            sale.paymentMethod,
            sale.amountPaid,
            sale.customerName ?? null,
            sale.subtotal,
            sale.vat,
            sale.total,
            sale.changeGiven,
            sale.profit,
            sale.createdAt,
            "pending"
        );

        // 4. Save individual sale items.
        for (const item of sale.items) {
            await db.runAsync(
                `
                INSERT INTO sale_items (
                    localSaleId,
                    productId,
                    stockProductIdAtSale,
                    productName,
                    quantity,
                    unitPrice,
                    costPrice,
                    total,
                    saleUnitType,
                    unitsPerPackAtSale,
                    stockQuantity
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `,
                sale.localSaleId,
                item.productId,
                item.stockProductIdAtSale,
                item.productName,
                item.quantity,
                item.unitPrice,
                item.costPrice,
                item.total,
                item.saleUnitType,
                item.unitsPerPackAtSale,
                item.stockQuantity
            );
        }

        // 5. Deduct from every cached SKU sharing the stock owner.
        for (const [stockProductId, requirement]
            of stockRequirements) {

            const result = await db.runAsync(
                `
                UPDATE products
                SET quantityInStock =
                    quantityInStock - ?
                WHERE id = ?
                `,
                requirement.quantity,
                stockProductId
            );

            if (result.changes !== 1) {
                throw new Error(
                    `Could not deduct shared stock for ${requirement.productName}.`
                );
            }
        }

        // 6. Add sale to sync queue.
        await db.runAsync(
            `
            INSERT INTO sync_queue (
                localSaleId,
                status,
                attempts,
                createdAt
            )
            VALUES (?, 'pending', 0, ?)
            `,
            sale.localSaleId,
            sale.createdAt
        );
    });

    console.log(
        `Local sale saved and shared stock deducted: ${sale.localSaleId}`
    );
}

export async function rejectLocalSale(
    localSaleId: string,
    errorMessage: string
): Promise<void> {
    const db = await getDatabase();

    await db.withTransactionAsync(async () => {

        // Only restore stock for a sale that has not
        // already been rejected or successfully synced.
        const sale = await db.getFirstAsync<{
            syncStatus: string;
        }>(
            `
            SELECT syncStatus
            FROM sales
            WHERE localSaleId = ?
            `,
            localSaleId
        );

        if (
            !sale ||
            sale.syncStatus === "rejected" ||
            sale.syncStatus === "synced"
        ) {
            return;
        }

        const items = await db.getAllAsync<{
            productId: number;
            stockProductIdAtSale: number | null;
            stockQuantity: number;
        }>(
            `
            SELECT
                productId,
                stockProductIdAtSale,
                stockQuantity
            FROM sale_items
            WHERE localSaleId = ?
            `,
            localSaleId
        );

        const stockRestorations = new Map<number, number>();

        for (const item of items) {
            const stockProductId =
                item.stockProductIdAtSale ?? item.productId;

            stockRestorations.set(
                stockProductId,
                (stockRestorations.get(stockProductId) ?? 0) +
                item.stockQuantity
            );
        }

        for (const [stockProductId, quantity] of stockRestorations) {
            await db.runAsync(
                `
                UPDATE products
                SET quantityInStock =
                    quantityInStock + ?
                WHERE id = ?
                `,
                quantity,
                stockProductId
            );
        }

        await db.runAsync(
            `
            UPDATE sales
            SET syncStatus = 'rejected'
            WHERE localSaleId = ?
            `,
            localSaleId
        );

        await db.runAsync(
            `
            UPDATE sync_queue
            SET
                status = 'rejected',
                errorMessage = ?,
                lastAttemptAt = ?
            WHERE localSaleId = ?
            `,
            errorMessage,
            new Date().toISOString(),
            localSaleId
        );
    });

    console.warn(`Local sale rejected: ${localSaleId}`);
}