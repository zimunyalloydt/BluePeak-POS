using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace bluepeak_api.Migrations
{
    public partial class AddProductNameSnapshotToSaleItems : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // 1. Add the column temporarily as nullable.
            migrationBuilder.AddColumn<string>(
                name: "ProductNameAtSale",
                table: "SaleItems",
                type: "varchar(150)",
                maxLength: 150,
                nullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");

            // 2. Populate historical sale items from Products.
            migrationBuilder.Sql("""
                UPDATE SaleItems si
                INNER JOIN Products p
                    ON si.ProductId = p.ProductId
                SET si.ProductNameAtSale = p.ProductName;
                """);

            // 3. Ensure any remaining null or empty values have a fallback.
            migrationBuilder.Sql("""
                UPDATE SaleItems
                SET ProductNameAtSale = 'Unknown product'
                WHERE ProductNameAtSale IS NULL
                   OR ProductNameAtSale = '';
                """);

            // 4. Make the column mandatory.
            migrationBuilder.AlterColumn<string>(
                name: "ProductNameAtSale",
                table: "SaleItems",
                type: "varchar(150)",
                maxLength: 150,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "varchar(150)",
                oldMaxLength: 150,
                oldNullable: true)
                .Annotation("MySql:CharSet", "utf8mb4");
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ProductNameAtSale",
                table: "SaleItems");
        }
    }
}