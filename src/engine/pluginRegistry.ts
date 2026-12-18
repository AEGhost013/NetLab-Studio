/**
 * @file pluginRegistry.ts
 * @description Selectores puros sobre la colección de ResourcePacks activos para extraer
 * esquemas de atributos, tipos de dispositivos extendidos, scripts ejecutables,
 * artículos de NetPedia y contexto adicional para los prompts de IA.
 */

import {
  CustomDeviceTypeDef,
  NetworkDevice,
  PluginAttributeSchema,
  PluginNetPediaTopic,
  PluginScriptAsset,
  ResourcePack,
} from '../types/network';

/** Retorna todos los tipos de dispositivo extendidos provenientes de complementos activos */
export function getActiveCustomDeviceTypes(packs: ResourcePack[]): CustomDeviceTypeDef[] {
  return packs.filter((p) => p.enabled).flatMap((p) => p.customDeviceTypes || []);
}

/** Retorna todos los esquemas de atributos personalizados de complementos activos */
export function getActiveAttributeSchemas(packs: ResourcePack[]): PluginAttributeSchema[] {
  const seen = new Set<string>();
  const result: PluginAttributeSchema[] = [];

  for (const pack of packs) {
    if (!pack.enabled) continue;
    for (const schema of pack.attributeSchemas || []) {
      const compositeKey = `${schema.target}:${schema.key}`;
      if (seen.has(compositeKey)) continue;
      seen.add(compositeKey);
      result.push({ ...schema, packId: schema.packId || pack.id });
    }
  }
  return result;
}

/** Filtra los esquemas de atributos aplicables a un dispositivo concreto */
export function resolveDeviceAttributeSchemas(
  device: NetworkDevice,
  schemas: PluginAttributeSchema[]
): PluginAttributeSchema[] {
  return schemas.filter((s) => {
    if (s.target !== 'device') return false;
    const matchesCustomType =
      s.customTypeIds && s.customTypeIds.length > 0
        ? Boolean(device.customDeviceTypeId && s.customTypeIds.includes(device.customDeviceTypeId))
        : false;
    const matchesBaseType =
      s.appliesToTypes && s.appliesToTypes.length > 0
        ? s.appliesToTypes.includes(device.type)
        : false;

    if (
      (!s.customTypeIds || s.customTypeIds.length === 0) &&
      (!s.appliesToTypes || s.appliesToTypes.length === 0)
    ) {
      return true;
    }
    return matchesCustomType || matchesBaseType;
  });
}

/** Retorna todos los scripts activos habilitados ordenados por complemento */
export function getActivePluginScripts(packs: ResourcePack[]): PluginScriptAsset[] {
  return packs
    .filter((p) => p.enabled)
    .flatMap((p) => (p.scripts || []).filter((s) => s.enabled));
}

/** Retorna los artículos de NetPedia aportados por complementos activos */
export function getActivePluginNetPediaTopics(packs: ResourcePack[]): PluginNetPediaTopic[] {
  return packs.filter((p) => p.enabled).flatMap((p) => p.netpediaTopics || []);
}

/** Recopila bloques de documentación extra para los prompts de IA */
export function getActivePluginAiContextBlocks(packs: ResourcePack[]): Array<{
  packName: string;
  version: string;
  contextText: string;
}> {
  return packs
    .filter((p) => p.enabled)
    .map((p) => {
      const chunks: string[] = [];
      if (p.aiPromptContext?.trim()) {
        chunks.push(p.aiPromptContext.trim());
      }
      if ((p.customDeviceTypes || []).length > 0) {
        chunks.push(
          `Nodos extendidos: ${(p.customDeviceTypes || [])
            .map((dt) => `${dt.name} (id:${dt.id}, base:${dt.baseType})`)
            .join(', ')}`
        );
      }
      if ((p.attributeSchemas || []).length > 0) {
        chunks.push(
          `Atributos declarados: ${(p.attributeSchemas || [])
            .map((a) => `${a.key} [${a.valueType}, default=${String(a.defaultValue)}]: ${a.description || a.label}`)
            .join(' | ')}`
        );
      }
      return {
        packName: p.name,
        version: p.version,
        contextText: chunks.join('\n'),
      };
    })
    .filter((b) => Boolean(b.contextText));
}
