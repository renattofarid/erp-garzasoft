import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const maxConfigBytes = 8 * 1024;
const suspiciousConfigCode = /\beval\s*\(|\batob\s*\(|\bfetch\s*\(|\bexec(?:Sync)?\s*\(|\bspawn(?:Sync)?\s*\(|\bnew\s+Function\b|\bchild_process\b|\bprocess\.env\.[A-Z0-9_]*(?:KEY|TOKEN|SECRET)\b/i;
const suspiciousScript = /\bnode\s+(?:\.\/)?init(?:\.[\w.-]+)?\b|\bnode\s+-e\b|\bcurl\b|\bwget\b|\binvoke-webrequest\b|\beval\s*\(|\batob\s*\(/i;
const buildConfigPattern = /^(?:vite|postcss|tailwind|rollup|webpack|babel)\.config\.[cm]?[jt]s$/i;

for (const name of ['init', 'init.js', 'init.mjs', 'init.cjs']) {
    if (fs.existsSync(path.join(root, name))) {
        throw new Error(`Se bloqueó ${name}: este proyecto no requiere un inicializador externo.`);
    }
}

const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const npmrc = fs.readFileSync(path.join(root, '.npmrc'), 'utf8');
if (!/^\s*ignore-scripts\s*=\s*true\s*$/im.test(npmrc)) {
    throw new Error('Se bloqueó la instalación: .npmrc debe mantener ignore-scripts=true.');
}

const vercelConfig = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
if (vercelConfig.buildCommand !== 'node scripts/check-build-inputs.mjs && npm run build') {
    throw new Error('Se bloqueó vercel.json: el build debe ejecutar primero la verificación de seguridad.');
}

for (const name of ['preinstall', 'install', 'postinstall', 'prepare']) {
    if (packageJson.scripts?.[name]) {
        throw new Error(`Se bloqueó el script npm "${name}": este proyecto no requiere scripts de instalación.`);
    }
}
for (const [name, command] of Object.entries(packageJson.scripts ?? {})) {
    if (suspiciousScript.test(command)) {
        throw new Error(`Se bloqueó el script npm "${name}" por contener un cargador o ejecutor remoto sospechoso.`);
    }
}

for (const name of fs.readdirSync(root).filter((entry) => buildConfigPattern.test(entry))) {
    const filename = path.join(root, name);
    if (!fs.existsSync(filename)) continue;

    const stats = fs.statSync(filename);
    const source = fs.readFileSync(filename, 'utf8');
    if (stats.size > maxConfigBytes || source.split(/\r?\n/).some((line) => line.length > 2048)) {
        throw new Error(`Se bloqueó ${name}: el archivo excede el tamaño normal permitido.`);
    }
    if (suspiciousConfigCode.test(source)) {
        throw new Error(`Se bloqueó ${name}: contiene código capaz de descargar o ejecutar código externo.`);
    }
}

console.log('Configuración de build verificada.');
