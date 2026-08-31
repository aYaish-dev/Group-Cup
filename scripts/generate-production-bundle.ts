import fs from "node:fs";
import path from "node:path";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const SEED_FILE = path.resolve(process.cwd(), "supabase/seed.sql");
const OUTPUT_FILE = path.resolve(process.cwd(), "supabase/production-bundle.sql");

function generateBundle() {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  let bundle = `-- =========================================================================\n`;
  bundle += `-- GROUP CUP — COMPLETE PRODUCTION DATABASE SCHEMA BUNDLE\n`;
  bundle += `-- Generated: ${new Date().toISOString()}\n`;
  bundle += `-- =========================================================================\n\n`;

  for (const file of files) {
    const filePath = path.join(MIGRATIONS_DIR, file);
    const content = fs.readFileSync(filePath, "utf8");
    bundle += `-- -------------------------------------------------------------------------\n`;
    bundle += `-- MIGRATION: ${file}\n`;
    bundle += `-- -------------------------------------------------------------------------\n`;
    bundle += content + "\n\n";
  }

  if (fs.existsSync(SEED_FILE)) {
    const seedContent = fs.readFileSync(SEED_FILE, "utf8");
    bundle += `-- -------------------------------------------------------------------------\n`;
    bundle += `-- SEED DATA: seed.sql\n`;
    bundle += `-- -------------------------------------------------------------------------\n`;
    bundle += seedContent + "\n";
  }

  fs.writeFileSync(OUTPUT_FILE, bundle, "utf8");
  console.log(`✓ Production bundle successfully generated: ${OUTPUT_FILE}`);
}

generateBundle();
