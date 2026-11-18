import { writeFile } from "node:fs/promises";
import { products } from "../src/data/products.js";

const columns = [
  "id",
  "name",
  "category",
  "price",
  "image",
  "description",
  "is_active",
];

const escapeCSV = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;

const rows = products.map((product) =>
  columns
    .map((column) => {
      if (column === "is_active") return "true";
      return escapeCSV(product[column]);
    })
    .join(","),
);

const csv = [columns.join(","), ...rows].join("\n");

await writeFile("products-seed.csv", csv, "utf8");

console.log(`Exported ${products.length} products successfully!`);
