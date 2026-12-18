/**
 * @file pluginZip.ts
 * @description Descompresor y validador 100% client-side de paquetes de complementos en formato .zip
 * usando JSZip + Sucrase, con protección contra Path Traversal, límites de tamaño/archivos,
 * soporte de documentación Markdown para NetPedia y generador descargable del plugin de ejemplo Firewall.
 */

import JSZip from 'jszip';
import {
  CustomDeviceTypeDef,
  DeviceType,
  PluginAttributeSchema,
  PluginNetPediaTopic,
  PluginScriptAsset,
  ResourcePack,
} from '../types/network';
import { createId } from './ipUtils';
import { parseAndValidateResourcePackJson } from './packSchema';
import { transpilePluginTs } from './pluginSandbox';
import { BUILTIN_SECOPS_PLUGIN_PACK } from '../data/builtinPacks';

const MAX_ZIP_FILES = 64;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 2 * 1024 * 1024; // 2 MB máximo en navegador
const VALID_BASE_TYPES: DeviceType[] = ['pc', 'switch', 'router', 'server', 'wan'];

function isSafeZipPath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\')) return false;
  if (path.includes('..') || path.includes('\0')) return false;
  return true;
}

/** Convierte un archivo Markdown sencillo del ZIP en una entrada estructurada de NetPedia */
function parseMarkdownToNetPediaTopic(
  rawMd: string,
  filePath: string,
  packId: string,
  packName: string
): PluginNetPediaTopic {
  const lines = rawMd.replace(/\r\n/g, '\n').split('\n');
  let title = filePath.split('/').pop()?.replace(/\.md$/i, '') || 'Documentación de Plugin';
  const summaryParts: string[] = [];
  const howItWorks: string[] = [];
  const keyTakeaways: string[] = [];
  const cliTips: Array<{ command: string; note: string }> = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('# ')) {
      title = trimmed.slice(2).trim();
      continue;
    }
    if (trimmed.startsWith('## ')) continue;
    if (trimmed.startsWith('> ')) {
      summaryParts.push(trimmed.slice(2).trim());
      continue;
    }
    const cliMatch = trimmed.match(/^-\s*`([^`]+)`\s*[—:-]\s*(.+)$/);
    if (cliMatch) {
      cliTips.push({ command: cliMatch[1].trim(), note: cliMatch[2].trim() });
      continue;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      keyTakeaways.push(trimmed.slice(2).trim());
      continue;
    }
    howItWorks.push(trimmed);
  }

  return {
    id: createId('np_zip'),
    packId,
    title,
    category: `Plugin · ${packName}`,
    level: 'Intermedio',
    summary:
      summaryParts.join(' ') ||
      howItWorks[0] ||
      `Documentación técnica incluida en ${filePath}.`,
    howItWorks: howItWorks.length > 0 ? howItWorks : ['Consulta los puntos clave y comandos CLI abajo.'],
    keyTakeaways: keyTakeaways.length > 0 ? keyTakeaways : ['Módulo cargado desde paquete ZIP.'],
    cliTips,
  };
}

/** Convierte un artículo NetPedia de plugin a Markdown estándar re-importable */
export function formatPluginTopicToMarkdown(topic: PluginNetPediaTopic): string {
  const lines: string[] = [
    `# ${topic.title}`,
    '',
    topic.summary ? `> ${topic.summary}` : '',
    '',
    topic.howItWorks.length > 0 ? '## Cómo funciona técnicamente' : '',
    ...topic.howItWorks,
    '',
    topic.keyTakeaways.length > 0 ? '## Puntos clave' : '',
    ...topic.keyTakeaways.map((k) => `- ${k}`),
    '',
    ...(topic.cliTips || []).map((c) => `- \`${c.command}\` — ${c.note}`),
  ];
  return lines.filter((l, idx, arr) => !(l === '' && arr[idx - 1] === '')).join('\n').trim() + '\n';
}

function slugifyFileName(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'netlab-plugin'
  );
}

/**
 * Descomprime y valida un archivo .zip de plugin completamente en el frontend.
 * Soporta manifest.json (o pack.json), scripts TypeScript/JS en cualquier subcarpeta (ej. scripts/*.ts),
 * nodos personalizados, esquemas de atributos, temas, misiones, retos, documentación .md para NetPedia
 * y contexto extra para IA (prompts/context.txt o aiPromptContext).
 */
export async function parseAndValidatePluginZip(
  fileBuffer: ArrayBuffer
): Promise<{ ok: boolean; pack?: ResourcePack; errors: string[]; fileList: string[] }> {
  const errors: string[] = [];
  let zip: JSZip;

  try {
    zip = await JSZip.loadAsync(fileBuffer);
  } catch (err) {
    return {
      ok: false,
      errors: [`No se pudo descomprimir el archivo .zip: ${(err as Error).message}`],
      fileList: [],
    };
  }

  const allEntries = Object.values(zip.files).filter((f) => !f.dir);
  if (allEntries.length === 0) {
    return { ok: false, errors: ['El archivo .zip está vacío.'], fileList: [] };
  }
  if (allEntries.length > MAX_ZIP_FILES) {
    return {
      ok: false,
      errors: [`El .zip supera el límite seguro de ${MAX_ZIP_FILES} archivos.`],
      fileList: [],
    };
  }

  const fileList: string[] = [];
  const textContents = new Map<string, string>();
  let totalBytes = 0;

  for (const entry of allEntries) {
    if (!isSafeZipPath(entry.name)) {
      errors.push(`Ruta insegura rechazada en el .zip: "${entry.name}".`);
      continue;
    }
    // Ignorar metadatos generados por macOS
    if (entry.name.startsWith('__MACOSX/') || entry.name.endsWith('.DS_Store')) {
      continue;
    }
    const content = await entry.async('string');
    totalBytes += content.length;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      errors.push('El contenido descomprimido supera el límite máximo permitido (2 MB).');
      break;
    }
    fileList.push(entry.name);
    textContents.set(entry.name, content);
  }

  if (errors.length > 0) {
    return { ok: false, errors, fileList };
  }

  // 1. Localizar manifest.json o pack.json en la raíz o un primer subdirectorio
  const manifestPath =
    fileList.find((p) => p === 'manifest.json' || p === 'pack.json') ||
    fileList.find((p) => p.endsWith('/manifest.json') || p.endsWith('/pack.json'));

  if (!manifestPath) {
    return {
      ok: false,
      errors: ['El archivo .zip debe incluir un archivo "manifest.json" (o "pack.json").'],
      fileList,
    };
  }

  const rawManifestStr = textContents.get(manifestPath) || '';
  let manifestData: Record<string, unknown>;
  try {
    manifestData = JSON.parse(rawManifestStr) as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      errors: [`manifest.json malformado: ${(err as Error).message}`],
      fileList,
    };
  }

  // Garantizar que parseAndValidateResourcePackJson pase aunque el plugin sólo aporte scripts/nodos/atributos
  const patchedManifest: Record<string, unknown> = {
    ...manifestData,
    profiles: Array.isArray(manifestData.profiles) ? manifestData.profiles : [],
    themes: Array.isArray(manifestData.themes) ? manifestData.themes : [],
    missions: Array.isArray(manifestData.missions) ? manifestData.missions : [],
    challenges: Array.isArray(manifestData.challenges) ? manifestData.challenges : [],
  };

  const hasExtendedCapabilities =
    (Array.isArray(manifestData.customDeviceTypes) && manifestData.customDeviceTypes.length > 0) ||
    (Array.isArray(manifestData.attributeSchemas) && manifestData.attributeSchemas.length > 0) ||
    (Array.isArray(manifestData.missions) && manifestData.missions.length > 0) ||
    (Array.isArray(manifestData.tutorials) && manifestData.tutorials.length > 0) ||
    fileList.some((p) => p.endsWith('.ts') || p.endsWith('.js'));

  const basePackRes = parseAndValidateResourcePackJson(
    JSON.stringify(patchedManifest),
    { allowEmptyCoreCollections: hasExtendedCapabilities }
  );

  if (!basePackRes.ok || !basePackRes.pack) {
    return { ok: false, errors: basePackRes.errors, fileList };
  }

  const pack = basePackRes.pack;

  // 2. Validar y registrar customDeviceTypes si vienen en el manifest
  const customDeviceTypes: CustomDeviceTypeDef[] = [...(pack.customDeviceTypes || [])];
  if (Array.isArray(manifestData.customDeviceTypes) && customDeviceTypes.length === 0) {
    (manifestData.customDeviceTypes as Array<Record<string, unknown>>).forEach((dt, idx) => {
      const name = typeof dt.name === 'string' ? dt.name.trim() : '';
      const baseType = dt.baseType as DeviceType;
      if (!name || !VALID_BASE_TYPES.includes(baseType)) {
        errors.push(`customDeviceTypes[${idx}] requiere "name" y "baseType" válido.`);
        return;
      }
      customDeviceTypes.push({
        id: typeof dt.id === 'string' && dt.id.trim() ? dt.id.trim() : createId('ctype'),
        packId: pack.id,
        name,
        categoryLabel: typeof dt.categoryLabel === 'string' ? dt.categoryLabel : undefined,
        baseType,
        accentColor: typeof dt.accentColor === 'string' ? dt.accentColor : '#F43F5E',
        defaultTtl: typeof dt.defaultTtl === 'number' ? dt.defaultTtl : undefined,
        interfacePrefix: typeof dt.interfacePrefix === 'string' ? dt.interfacePrefix : undefined,
        interfaceCount: typeof dt.interfaceCount === 'number' ? dt.interfaceCount : undefined,
        promptTemplate: typeof dt.promptTemplate === 'string' ? dt.promptTemplate : undefined,
        notes: typeof dt.notes === 'string' ? dt.notes : undefined,
        defaultAttributes:
          dt.defaultAttributes && typeof dt.defaultAttributes === 'object'
            ? (dt.defaultAttributes as CustomDeviceTypeDef['defaultAttributes'])
            : undefined,
      });
    });
  }

  // 3. Compilar scripts TypeScript / JS incluidos en el ZIP
  const scripts: PluginScriptAsset[] = [];
  const declaredScriptPaths = Array.isArray(manifestData.scripts)
    ? manifestData.scripts.filter((s): s is string => typeof s === 'string')
    : [];

  const discoveredScriptPaths =
    declaredScriptPaths.length > 0
      ? declaredScriptPaths
      : fileList.filter((p) => (p.endsWith('.ts') || p.endsWith('.js')) && !p.endsWith('.d.ts'));

  for (const relPath of discoveredScriptPaths) {
    const matchedPath =
      fileList.find((f) => f === relPath) ||
      fileList.find((f) => f.endsWith(`/${relPath}`));
    if (!matchedPath) {
      errors.push(`No se encontró el script declarado "${relPath}" dentro del .zip.`);
      continue;
    }
    const sourceTs = textContents.get(matchedPath) || '';
    const isTs = matchedPath.toLowerCase().endsWith('.ts');
    const transpiled = isTs
      ? transpilePluginTs(sourceTs, matchedPath)
      : { ok: true, code: sourceTs };

    if (!transpiled.ok || !transpiled.code) {
      errors.push(transpiled.error || `Error compilando ${matchedPath}`);
      continue;
    }

    scripts.push({
      id: createId('scr'),
      packId: pack.id,
      path: matchedPath,
      language: isTs ? 'ts' : 'js',
      sourceTs,
      compiledJs: transpiled.code,
      enabled: true,
    });
  }

  // 4. Extraer artículos NetPedia desde archivos .md incluidos en el ZIP evitando duplicados
  const netpediaTopics: PluginNetPediaTopic[] = [...(pack.netpediaTopics || [])];
  const seenTopicTitles = new Set(
    netpediaTopics.map((t) => t.title.trim().toLowerCase())
  );
  for (const path of fileList) {
    if (!path.toLowerCase().endsWith('.md')) continue;
    const rawMd = textContents.get(path) || '';
    if (!rawMd.trim()) continue;
    const parsedTopic = parseMarkdownToNetPediaTopic(rawMd, path, pack.id, pack.name);
    const titleKey = parsedTopic.title.trim().toLowerCase();
    if (!seenTopicTitles.has(titleKey)) {
      seenTopicTitles.add(titleKey);
      netpediaTopics.push(parsedTopic);
    }
  }

  // 5. Extraer contexto IA adicional desde manifest o archivo prompts/context.txt / ai-context.txt
  const aiContextFiles = fileList.filter((p) =>
    /(?:ai-context|context|prompt)\.(?:txt|md)$/i.test(p)
  );
  const seenAiChunks = new Set<string>();
  const extraAiChunks: string[] = [];
  for (const rawChunk of [
    pack.aiPromptContext || '',
    ...aiContextFiles.map((f) => textContents.get(f) || ''),
  ]) {
    const clean = rawChunk.trim();
    if (!clean || seenAiChunks.has(clean)) continue;
    seenAiChunks.add(clean);
    extraAiChunks.push(clean);
  }

  if (errors.length > 0) {
    return { ok: false, errors, fileList };
  }

  const finalPack: ResourcePack = {
    ...pack,
    sourceFormat: 'zip',
    manifestFiles: fileList,
    customDeviceTypes,
    attributeSchemas: (pack.attributeSchemas || []) as PluginAttributeSchema[],
    scripts,
    netpediaTopics,
    aiPromptContext: extraAiChunks.join('\n\n') || undefined,
  };

  return { ok: true, pack: finalPack, errors: [], fileList };
}

/**
 * Construye una vista previa estructurada de los archivos que compondrán un .zip de plugin,
 * reutilizada tanto por el generador ZIP como por la vista previa de NetLab Studio Plugin Tool.
 */
export function buildPluginZipVirtualFiles(
  pack: ResourcePack,
  options: { customId?: string; customName?: string } = {}
): Array<{ path: string; content: string }> {
  const effectiveScripts = pack.scripts || [];
  const effectiveTopics = pack.netpediaTopics || [];

  const manifest: Record<string, unknown> = {
    id: options.customId || pack.id,
    name: options.customName || pack.name,
    version: pack.version || '1.0.0',
    ...(pack.author ? { author: pack.author } : {}),
    description: pack.description || 'Plugin modular de NetLab Studio',
    profiles: pack.profiles || [],
    ...(pack.themes && pack.themes.length > 0 ? { themes: pack.themes } : {}),
    ...(pack.missions && pack.missions.length > 0 ? { missions: pack.missions } : {}),
    ...(pack.challenges && pack.challenges.length > 0
      ? { challenges: pack.challenges }
      : {}),
    ...(pack.customDeviceTypes && pack.customDeviceTypes.length > 0
      ? { customDeviceTypes: pack.customDeviceTypes }
      : {}),
    ...(pack.attributeSchemas && pack.attributeSchemas.length > 0
      ? { attributeSchemas: pack.attributeSchemas }
      : {}),
    ...(effectiveScripts.length > 0
      ? { scripts: effectiveScripts.map((s) => s.path) }
      : {}),
    ...(pack.aiPromptContext ? { aiPromptContext: pack.aiPromptContext } : {}),
  };

  const files: Array<{ path: string; content: string }> = [
    { path: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
  ];

  for (const script of effectiveScripts) {
    const cleanPath = script.path.replace(/^\/+/, '') || 'scripts/main.ts';
    files.push({ path: cleanPath, content: script.sourceTs });
  }

  effectiveTopics.forEach((topic, idx) => {
    const slug = slugifyFileName(topic.title || `doc-${idx + 1}`);
    files.push({
      path: `docs/${slug}.md`,
      content: formatPluginTopicToMarkdown(topic),
    });
  });

  if (pack.aiPromptContext?.trim()) {
    files.push({
      path: 'prompts/ai-context.txt',
      content: `${pack.aiPromptContext.trim()}\n`,
    });
  }

  return files;
}

/**
 * Empaqueta cualquier ResourcePack / Plugin en un archivo .zip válido y re-importable
 * directamente en el navegador usando JSZip.
 */
export async function buildPluginZipFromPack(
  pack: ResourcePack,
  options: { customId?: string; customName?: string } = {}
): Promise<Blob> {
  const zip = new JSZip();
  const virtualFiles = buildPluginZipVirtualFiles(pack, options);
  for (const file of virtualFiles) {
    zip.file(file.path, file.content);
  }
  return zip.generateAsync({ type: 'blob' });
}

/** Dispara la descarga inmediata de un ResourcePack / Plugin en formato .zip */
export async function triggerPluginZipDownload(
  pack: ResourcePack,
  options: { customId?: string; customName?: string; fileName?: string } = {}
): Promise<void> {
  const blob = await buildPluginZipFromPack(pack, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = options.fileName || `${slugifyFileName(options.customName || pack.name)}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Empaqueta en el navegador el plugin de ejemplo "Seguridad Perimetral (Firewall, Portal Cautivo & VPN)"
 * para estudiarlo o adaptarlo.
 */
export async function buildExampleFirewallPluginZip(): Promise<Blob> {
  const examplePack = BUILTIN_SECOPS_PLUGIN_PACK;
  return buildPluginZipFromPack(examplePack, {
    customId: `${examplePack.id}-custom`,
    customName: `${examplePack.name} (ZIP Ejemplo)`,
  });
}
