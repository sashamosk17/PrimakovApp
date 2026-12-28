const fs = require("fs");
const path = require("path");

const srcDir = path.join(__dirname, "..", "src", "infrastructure", "database", "migrations");
const destDir = path.join(__dirname, "..", "dist", "infrastructure", "database", "migrations");

if (fs.existsSync(srcDir)) {
  fs.mkdirSync(destDir, { recursive: true });
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith(".sql"));
  for (const file of files) {
    fs.copyFileSync(path.join(srcDir, file), path.join(destDir, file));
  }
  console.log(`✓ Copied ${files.length} SQL migration files to ${destDir}`);
}


// Демонстрационные планы этажей: tsc копирует только код
const demoIndoor = path.join("infrastructure", "database", "demo", "demoIndoor.json");
fs.mkdirSync(path.dirname(path.join(__dirname, "..", "dist", demoIndoor)), { recursive: true });
fs.copyFileSync(path.join(__dirname, "..", "src", demoIndoor), path.join(__dirname, "..", "dist", demoIndoor));
console.log("✓ Copied demoIndoor.json");

// Шрифты PDF-выгрузки
const fontsFrom = path.join(__dirname, "..", "src", "infrastructure", "report", "fonts");
const fontsTo = path.join(__dirname, "..", "dist", "infrastructure", "report", "fonts");
fs.mkdirSync(fontsTo, { recursive: true });
// Не cpSync: в Node на Windows он обрывает процесс, если в пути есть кириллица
for (const file of fs.readdirSync(fontsFrom)) fs.copyFileSync(path.join(fontsFrom, file), path.join(fontsTo, file));
console.log("✓ Copied report fonts");
