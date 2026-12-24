import "dotenv/config";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import connectDB from "../config/database";
import { Admin, Category, Product, Variant } from "../models";
import { slugify } from "../utils";

// Placeholder photos - replace them from the admin panel with real product shots
const img = (seed: string) => ({
  url: `https://placehold.co/800x1000/fdeeee/b5525c.png?text=${encodeURIComponent(seed.replace(/-/g, " "))}`,
  alt: seed.replace(/-/g, " "),
});

const categories = ["Skincare", "Makeup", "Hair Care", "Fragrance"];

// prices are in paise
const products = [
  {
    name: "Rose Glow Face Serum",
    category: "Skincare",
    featured: true,
    description: "A lightweight serum with rose extract and hyaluronic acid for a soft, dewy finish.",
    variants: [
      { sku: "SER-ROSE-30", name: "30 ml", price: 149900, compareAtPrice: 179900, stock: 25 },
      { sku: "SER-ROSE-50", name: "50 ml", price: 219900, stock: 12 },
    ],
  },
  {
    name: "Velvet Matte Lipstick",
    category: "Makeup",
    featured: true,
    description: "Long-wear matte colour with a creamy, non-drying formula.",
    variants: [
      { sku: "LIP-VEL-NUDE", name: "Nude Rose", price: 79900, stock: 40 },
      { sku: "LIP-VEL-BERRY", name: "Berry Wine", price: 79900, stock: 30 },
      { sku: "LIP-VEL-CORAL", name: "Soft Coral", price: 79900, stock: 1 },
    ],
  },
  {
    name: "Hydra Dew Moisturiser",
    category: "Skincare",
    featured: true,
    description: "Gel-cream moisturiser that keeps skin hydrated for 24 hours.",
    variants: [{ sku: "MOI-HYD-50", name: "50 g", price: 129900, stock: 18 }],
  },
  {
    name: "Silk Repair Hair Oil",
    category: "Hair Care",
    featured: false,
    description: "Argan and jojoba oil blend that tames frizz and adds shine.",
    variants: [
      { sku: "OIL-SILK-100", name: "100 ml", price: 99900, stock: 22 },
      { sku: "OIL-SILK-200", name: "200 ml", price: 169900, stock: 9 },
    ],
  },
  {
    name: "Petal Eau de Parfum",
    category: "Fragrance",
    featured: true,
    description: "A fresh floral fragrance with notes of peony, pear and white musk.",
    variants: [
      { sku: "EDP-PET-30", name: "30 ml", price: 189900, stock: 15 },
      { sku: "EDP-PET-50", name: "50 ml", price: 279900, stock: 8 },
    ],
  },
  {
    name: "Cloud Cushion Foundation",
    category: "Makeup",
    featured: false,
    description: "Buildable medium coverage with a natural skin-like finish and SPF 30.",
    variants: [
      { sku: "FND-CLD-IVORY", name: "Ivory", price: 159900, stock: 14 },
      { sku: "FND-CLD-BEIGE", name: "Warm Beige", price: 159900, stock: 20 },
      { sku: "FND-CLD-SAND", name: "Sand", price: 159900, stock: 0 },
    ],
  },
];

const seed = async () => {
  await connectDB();

  const email = (process.env.SEED_ADMIN_EMAIL || "admin@example.com").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "Admin@12345";

  if (!(await Admin.exists({ email }))) {
    await Admin.create({ name: "Store Admin", email, password: await bcrypt.hash(password, 12) });
    console.log(`Admin created: ${email}`);
  } else {
    console.log(`Admin already exists: ${email}`);
  }

  if (await Product.exists({})) {
    console.log("Products already exist - skipping catalogue seed");
    return;
  }

  const created = await Category.insertMany(categories.map((name) => ({ name, slug: slugify(name) })));
  const categoryId = Object.fromEntries(created.map((c) => [c.name, c._id]));

  for (const item of products) {
    const product = await Product.create({
      name: item.name,
      slug: slugify(item.name),
      description: item.description,
      category: categoryId[item.category],
      images: [img(slugify(item.name)), img(`${slugify(item.name)}-2`)],
      tags: [item.category.toLowerCase()],
      status: "active",
      isFeatured: item.featured,
      minPrice: Math.min(...item.variants.map((v) => v.price)),
    });
    await Variant.insertMany(item.variants.map((v) => ({ ...v, product: product._id })));
  }
  console.log(`Seeded ${categories.length} categories and ${products.length} products`);
};

seed()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
