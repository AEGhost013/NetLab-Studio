/**
 * @file pluginSandbox.ts
 * @description Compilador TypeScript en navegador (Sucrase) y sandbox de ejecución aislada
 * mediante Web Worker efímero con timeout estricto y bloqueo de APIs de red, DOM y almacenamiento.
 */

import { transform } from 'sucrase';
import {
  NetworkDevice,
  PacketProtocol,
  PluginAttributeValue,
  PluginScriptAsset,
} from '../types/network';

export type PluginHookName =
  | 'onCliCommand'
  | 'onBeforeTransmit'
  | 'onPacketHop'
  | 'onAfterDeliver'
  | 'onValidateAssertion';

export interface PluginHookPacketInput {
  protocol: PacketProtocol;
  srcIp: string;
  dstIp: string;
  vlanTag?: number;
  payloadSummary: string;
  customFlags?: Record<string, PluginAttributeValue>;
}

export interface PluginCliHookResult {
  handled: boolean;
  lines?: Array<{ kind: 'output' | 'error' | 'success' | 'info'; text: string }>;
  updatedAttributes?: Record<string, PluginAttributeValue>;
  updatedPluginData?: Record<string, unknown>;
  clearTerminal?: boolean;
}

export interface PluginPacketHookResult {
  action: 'ALLOW' | 'DROP' | 'ALERT' | 'MUTATE';
  reason?: string;
  annotation?: string;
  mutatedFlags?: Record<string, PluginAttributeValue>;
  updatedAttributes?: Record<string, PluginAttributeValue>;
  updatedPluginData?: Record<string, unknown>;
}

export interface PluginAssertionHookResult {
  handled: boolean;
  passed: boolean;
  detail?: string;
}

const WORKER_TIMEOUT_MS = 1500;

/**
 * Transpila código fuente TypeScript de un plugin a JavaScript CommonJS seguro
 * en el navegador usando Sucrase (sin enviar código a servidores externos).
 */
export function transpilePluginTs(
  sourceTs: string,
  filename = 'plugin.ts'
): { ok: boolean; code?: string; error?: string } {
  try {
    const result = transform(sourceTs, {
      transforms: ['typescript', 'imports'],
      filePath: filename,
    });
    return { ok: true, code: result.code };
  } catch (err) {
    return {
      ok: false,
      error: `Error de sintaxis TypeScript en "${filename}": ${(err as Error).message}`,
    };
  }
}

/**
 * Construye el cuerpo del Web Worker aislado donde se evaluará el JS compilado del plugin.
 * Sombrea APIs sensibles del navegador (fetch, XHR, WebSocket, storage, caches, navigator, importScripts)
 * y expone únicamente un contexto serializable JSON.
 */
function buildSandboxedWorkerCode(): string {
  return `
    "use strict";
    self.onmessage = async function(ev) {
      var msg = ev.data || {};
      var compiledJs = msg.compiledJs || "";
      var hookName = msg.hookName;
      var payload = msg.payload;
      try {
        var exportsObj = {};
        var moduleObj = { exports: exportsObj };
        var safeConsole = {
          log: function() {},
          warn: function() {},
          error: function() {},
          info: function() {}
        };
        var runner = new Function(
          "exports",
          "module",
          "console",
          "fetch",
          "XMLHttpRequest",
          "WebSocket",
          "EventSource",
          "importScripts",
          "localStorage",
          "sessionStorage",
          "indexedDB",
          "caches",
          "navigator",
          "location",
          "document",
          "window",
          "globalThis",
          "\\"use strict\\";\\n" + compiledJs + "\\nreturn module.exports;"
        );
        var exported = runner(
          exportsObj,
          moduleObj,
          safeConsole,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined
        );
        var fn = exported && typeof exported[hookName] === "function" ? exported[hookName] : null;
        if (!fn) {
          self.postMessage({ ok: true, hasHook: false, result: null });
          return;
        }
        var out = await Promise.resolve(fn(payload));
        self.postMessage({ ok: true, hasHook: true, result: out === undefined ? null : out });
      } catch (err) {
        self.postMessage({
          ok: false,
          error: err && err.message ? String(err.message) : String(err)
        });
      }
    };
  `;
}

/**
 * Ejecuta un hook de un script de complemento dentro de un Web Worker efímero con timeout.
 */
export async function runPluginHookInWorker<TResult = unknown>(
  script: PluginScriptAsset,
  hookName: PluginHookName,
  payload: unknown
): Promise<{ ok: boolean; hasHook: boolean; result: TResult | null; error?: string }> {
  if (!script.enabled || !script.compiledJs) {
    return { ok: true, hasHook: false, result: null };
  }

  // Optimización rápida: evitar instanciar Worker si el código ni siquiera menciona el hook
  if (!script.compiledJs.includes(hookName)) {
    return { ok: true, hasHook: false, result: null };
  }

  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') {
    return {
      ok: false,
      hasHook: false,
      result: null,
      error: 'Web Workers no disponibles en este entorno.',
    };
  }

  const workerBlob = new Blob([buildSandboxedWorkerCode()], {
    type: 'application/javascript',
  });
  const workerUrl = URL.createObjectURL(workerBlob);

  return new Promise((resolve) => {
    let settled = false;
    let worker: Worker | null = null;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        worker?.terminate();
      } catch {
        // Ignorar
      }
      URL.revokeObjectURL(workerUrl);
      resolve({
        ok: false,
        hasHook: true,
        result: null,
        error: `Timeout (${WORKER_TIMEOUT_MS}ms) ejecutando ${hookName} en ${script.path}`,
      });
    }, WORKER_TIMEOUT_MS);

    try {
      worker = new Worker(workerUrl);
      worker.onmessage = (ev: MessageEvent) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          worker?.terminate();
        } catch {
          // Ignorar
        }
        URL.revokeObjectURL(workerUrl);
        const data = ev.data || {};
        if (!data.ok) {
          resolve({
            ok: false,
            hasHook: true,
            result: null,
            error: String(data.error || 'Error interno en script de plugin'),
          });
          return;
        }
        resolve({
          ok: true,
          hasHook: Boolean(data.hasHook),
          result: (data.result ?? null) as TResult | null,
        });
      };

      worker.onerror = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          worker?.terminate();
        } catch {
          // Ignorar
        }
        URL.revokeObjectURL(workerUrl);
        resolve({
          ok: false,
          hasHook: true,
          result: null,
          error: err.message || 'Fallo en Web Worker del plugin.',
        });
      };

      worker.postMessage({
        compiledJs: script.compiledJs,
        hookName,
        payload,
      });
    } catch (err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      URL.revokeObjectURL(workerUrl);
      resolve({
        ok: false,
        hasHook: false,
        result: null,
        error: (err as Error).message,
      });
    }
  });
}

/** Construye una instantánea serializable y segura de un dispositivo para enviar al Web Worker */
export function serializeDeviceForPlugin(device: NetworkDevice) {
  return {
    id: device.id,
    name: device.name,
    type: device.type,
    customDeviceTypeId: device.customDeviceTypeId,
    vendorBrand: device.vendorBrand,
    vendorLabel: device.vendorLabel,
    defaultGateway: device.defaultGateway,
    dnsServer: device.dnsServer,
    customAttributes: { ...(device.customAttributes || {}) },
    pluginData: { ...(device.pluginData || {}) },
    interfaces: device.interfaces.map((i) => ({
      name: i.name,
      mac: i.mac,
      ip: i.ip,
      cidr: i.cidr,
      adminUp: i.adminUp,
      switchMode: i.switchMode,
      accessVlan: i.accessVlan,
      allowedVlans: [...i.allowedVlans],
      customAttributes: { ...(i.customAttributes || {}) },
    })),
    routesCount: device.routes.length,
    natRulesCount: device.natRules.length,
    services: {
      httpEnabled: Boolean(device.services.httpEnabled),
      dnsEnabled: Boolean(device.services.dnsEnabled),
      dhcpEnabled: Boolean(device.services.dhcp?.enabled),
    },
  };
}
