/**
 * Одоо байгаа файлуудыг public/uploads/ → private/uploads/ руу зөөнө.
 * avatars/ болон logos/ нээлттэй хэвээр үлдэнэ — зөөхгүй.
 *
 * Ажиллуулах: npx tsx scripts/migrate-uploads-to-private.ts
 *
 * АНХААРАЛ:
 *   - Эхлэхийн өмнө back-up хийх.
 *   - Хэрвээ апп ажиллаж байвал зогсоогоод ажиллуулна (race condition болохгүйн тулд).
 *   - Амжилттай дууссаны дараа public/uploads/ дотрох зөөгдсөн хавтасуудыг гараар устгаж болно.
 *   - DB-д хадгалагдсан file_url нь "/uploads/..." хэвийн хэвээр — өөрчлөх шаардлагагүй.
 */

import fs from "fs/promises";
import path from "path";
import { existsSync } from "fs";

const CWD = process.cwd();
const PUBLIC_UPLOADS = path.join(CWD, "public", "uploads");
const PRIVATE_UPLOADS = path.join(CWD, "private", "uploads");

// avatars/ болон logos/ нээлттэй хэвээр үлдэнэ
const SKIP_DIRS = new Set(["avatars", "logos"]);

async function moveDir(src: string, dest: string): Promise<{ moved: number; skipped: number }> {
  let moved = 0;
  let skipped = 0;

  const entries = await fs.readdir(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      await fs.mkdir(destPath, { recursive: true });
      const result = await moveDir(srcPath, destPath);
      moved += result.moved;
      skipped += result.skipped;
    } else if (entry.isFile()) {
      if (existsSync(destPath)) {
        console.log(`  SKIP (exists): ${destPath}`);
        skipped++;
      } else {
        await fs.copyFile(srcPath, destPath);
        await fs.unlink(srcPath);
        moved++;
      }
    }
  }

  return { moved, skipped };
}

async function main() {
  console.log("=== Upload migration: public/uploads/ → private/uploads/ ===\n");

  if (!existsSync(PUBLIC_UPLOADS)) {
    console.log("public/uploads/ олдсонгүй. Гарав.");
    return;
  }

  await fs.mkdir(PRIVATE_UPLOADS, { recursive: true });

  const topDirs = await fs.readdir(PUBLIC_UPLOADS, { withFileTypes: true });

  for (const entry of topDirs) {
    if (!entry.isDirectory()) continue;

    if (SKIP_DIRS.has(entry.name)) {
      console.log(`SKIP (public): ${entry.name}/`);
      continue;
    }

    const srcDir = path.join(PUBLIC_UPLOADS, entry.name);
    const destDir = path.join(PRIVATE_UPLOADS, entry.name);

    console.log(`Зөөж байна: ${entry.name}/`);
    await fs.mkdir(destDir, { recursive: true });

    const { moved, skipped } = await moveDir(srcDir, destDir);
    console.log(`  → ${moved} файл зөөгдлөө, ${skipped} орхив\n`);
  }

  console.log("Дууслаа. Доорхыг шалгана уу:");
  console.log("  1. private/uploads/ — файлууд байгаа эсэх");
  console.log("  2. Апп ажиллуулж HR/chat/letters/файлын сан хэвийн ажиллаж байгаа эсэх");
  console.log("  3. public/uploads/ дотрох хоосон хавтасуудыг устгаж болно (avatars, logos үлдээнэ)");
}

main().catch((err) => {
  console.error("Алдаа:", err);
  process.exit(1);
});
