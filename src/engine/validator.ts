/**
 * @file validator.ts
 * @description Motor de evaluación automática de aserciones para Misiones Guiadas y Retos de Ingeniería.
 * Ejecuta pruebas reales sobre el motor L2/L3/DHCP/DNS/NAT y valida límites de presupuesto BOM.
 */

import {
  AssertionResult,
  NetworkTopology,
  PacketTrace,
  PluginScriptAsset,
  ValidationAssertion,
} from '../types/network';
import { calculateBom } from './ipUtils';
import { cloneTopology } from './deviceFactory';
import {
  runHttpSimulation,
  runHttpSimulationWithPlugins,
  runPingSimulation,
  runPingSimulationWithPlugins,
} from './networkEngine';
import {
  PluginAssertionHookResult,
  runPluginHookInWorker,
  serializeDeviceForPlugin,
} from './pluginSandbox';
import { calculatePhysicalBom, isDeviceInsideRect } from './physicalArchitecture';

export interface EvaluationSummary {
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  results: AssertionResult[];
  traces: PacketTrace[];
  updatedTopology: NetworkTopology;
}

/** Evalúa un conjunto de aserciones sobre una topología real (núcleo síncrono) */
export function evaluateAssertions(
  topology: NetworkTopology,
  assertions: ValidationAssertion[]
): EvaluationSummary {
  let workingTopo = cloneTopology(topology);
  const results: AssertionResult[] = [];
  const traces: PacketTrace[] = [];

  for (const assertion of assertions) {
    switch (assertion.type) {
      case 'min_devices': {
        const count = assertion.deviceType
          ? workingTopo.devices.filter((d) => d.type === assertion.deviceType).length
          : workingTopo.devices.length;
        const passed = count >= assertion.count;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `Cumplido (${count} encontrados)`
            : `Requeridos al menos ${assertion.count}, actuales: ${count}`,
        });
        break;
      }

      case 'link_exists': {
        const count = workingTopo.links.length;
        const passed = count >= assertion.minLinks;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `Cumplido (${count} enlace/s activo/s)`
            : `Se requieren al menos ${assertion.minLinks} enlace/s conectados`,
        });
        break;
      }

      case 'budget_limit': {
        const bom = workingTopo.floorplan
          ? calculatePhysicalBom(workingTopo)
          : calculateBom(workingTopo);
        const passed = bom.totalCost <= assertion.maxBudget;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `Costo $${bom.totalCost} dentro del límite ($${assertion.maxBudget})`
            : `Presupuesto excedido: $${bom.totalCost} > $${assertion.maxBudget}`,
        });
        break;
      }

      case 'physical_integrity': {
        if (!workingTopo.floorplan) {
          results.push({
            assertionId: assertion.id,
            description: assertion.description,
            passed: true,
            detail: 'Sin restricciones de plano físico activas',
          });
          break;
        }
        const bom = calculatePhysicalBom(workingTopo);
        const issues: string[] = [];
        for (const link of workingTopo.links) {
          const st = bom.linkStatuses[link.id];
          if (!st) continue;
          if (st.exceedsCat6Limit) {
            issues.push(`Cat6 de ${st.lengthMeters}m (>100m)`);
          }
          if (st.blockedByWall) {
            issues.push(`Cruza muro bloqueado sin ducto`);
          } else if (!assertion.allowPenalizedWalls && st.wallViolations.length > 0) {
            issues.push(`Cruza ${st.wallViolations[0].wallName} sin bandeja/ducto`);
          }
        }
        const passed = issues.length === 0;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `${workingTopo.links.length} enlace(s) verificados dentro de norma física y ductos`
            : `Infracciones físicas: ${issues.slice(0, 3).join(' · ')}`,
        });
        break;
      }

      case 'rack_placement': {
        const racks = (workingTopo.floorplan?.racks || []).filter((r) => {
          if (assertion.rackId && r.id !== assertion.rackId) return false;
          if (assertion.rackType && r.rackType !== assertion.rackType) return false;
          return true;
        });
        const matchingDevs = workingTopo.devices.filter((dev) => {
          if (assertion.deviceType && dev.type !== assertion.deviceType) return false;
          return racks.some((rack) => isDeviceInsideRect(dev, rack));
        });
        const passed = matchingDevs.length >= assertion.minDevices;
        const targetLabel =
          assertion.rackId || assertion.rackType || 'Rack MDF/IDF';
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `${matchingDevs.length} equipo(s) ubicado(s) correctamente dentro de ${targetLabel}`
            : `Coloca al menos ${assertion.minDevices} ${assertion.deviceType || 'equipo(s)'} dentro de ${targetLabel}`,
        });
        break;
      }

      case 'vlan_configured': {
        let matchingPorts = 0;
        for (const dev of workingTopo.devices) {
          if (dev.type !== 'switch') continue;
          for (const iface of dev.interfaces) {
            if (iface.switchMode === 'access' && iface.accessVlan === assertion.vlanId) {
              matchingPorts += 1;
            }
            if (iface.switchMode === 'trunk' && iface.allowedVlans.includes(assertion.vlanId)) {
              matchingPorts += 1;
            }
          }
        }
        const minReq = assertion.minPorts ?? 1;
        const passed = matchingPorts >= minReq;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `VLAN ${assertion.vlanId} activa en ${matchingPorts} puerto(s)`
            : `Configura VLAN ${assertion.vlanId} en al menos ${minReq} puerto(s) de switch`,
        });
        break;
      }

      case 'dhcp_leased': {
        const dev = workingTopo.devices.find(
          (d) => d.name.toLowerCase() === assertion.deviceName.toLowerCase()
        );
        if (!dev) {
          results.push({
            assertionId: assertion.id,
            description: assertion.description,
            passed: false,
            detail: `Equipo ${assertion.deviceName} no encontrado`,
          });
          break;
        }
        const leased = workingTopo.devices.some((srv) => {
          if (!srv.services.dhcp?.enabled) return false;
          const leases = Object.values(srv.services.dhcp.leases);
          return dev.interfaces.some((i) =>
            leases.some((l) => l.mac === i.mac && l.ip === i.ip)
          );
        });
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed: leased,
          detail: leased
            ? `${dev.name} tiene concesión DHCP activa (${dev.interfaces[0]?.ip})`
            : `Ejecuta "dhclient" en ${dev.name} tras habilitar el servidor DHCP`,
        });
        break;
      }

      case 'nat_active': {
        const routers = workingTopo.devices.filter((d) => {
          if (d.type !== 'router') return false;
          if (assertion.routerName && d.name.toLowerCase() !== assertion.routerName.toLowerCase()) {
            return false;
          }
          return d.natRules.length > 0 && d.natTranslations.length > 0;
        });
        const passed = routers.length > 0;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `NAT activo con ${routers[0].natTranslations.length} traducción(es) registradas`
            : 'Configura regla SNAT/DNAT en el router y genera tráfico para registrar traducciones',
        });
        break;
      }

      case 'attribute_check': {
        const dev = workingTopo.devices.find(
          (d) => d.name.toLowerCase() === assertion.deviceName.toLowerCase()
        );
        if (!dev) {
          results.push({
            assertionId: assertion.id,
            description: assertion.description,
            passed: false,
            detail: `Equipo "${assertion.deviceName}" no encontrado`,
          });
          break;
        }
        const actual = dev.customAttributes?.[assertion.attributeKey];
        const passed = actual === assertion.expectedValue;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: passed
            ? `${dev.name}.${assertion.attributeKey} == ${JSON.stringify(actual)}`
            : `Esperado ${assertion.attributeKey}=${JSON.stringify(assertion.expectedValue)}, actual=${JSON.stringify(actual)}`,
        });
        break;
      }

      case 'plugin_assertion': {
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed: false,
          detail: `Regla personalizada "${assertion.ruleId}" requiere evaluación con scripts de plugin.`,
        });
        break;
      }

      case 'reachability': {
        const fromDev = workingTopo.devices.find(
          (d) => d.name.toLowerCase() === assertion.fromDeviceName.toLowerCase()
        );
        if (!fromDev) {
          results.push({
            assertionId: assertion.id,
            description: assertion.description,
            passed: false,
            detail: `Equipo origen "${assertion.fromDeviceName}" no existe en la topología`,
          });
          break;
        }

        const targetByName = workingTopo.devices.find(
          (d) => d.name.toLowerCase() === assertion.toTarget.toLowerCase()
        );
        const resolvedTarget = targetByName?.interfaces.find((i) => i.ip)?.ip || assertion.toTarget;

        const simResult =
          assertion.protocol === 'HTTPS'
            ? runHttpSimulation(workingTopo, fromDev.id, resolvedTarget, { protocol: 'HTTPS' })
            : assertion.protocol === 'HTTP'
            ? runHttpSimulation(workingTopo, fromDev.id, resolvedTarget, { protocol: 'HTTP' })
            : runPingSimulation(workingTopo, fromDev.id, resolvedTarget);

        workingTopo = simResult.updatedTopology;
        traces.push(simResult.trace);

        const passed = simResult.trace.success === assertion.expected;
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed,
          detail: assertion.expected
            ? simResult.trace.success
              ? `Conectividad verificada: ${simResult.trace.summary}`
              : `Fallo esperado de conexión: ${simResult.trace.summary}`
            : !simResult.trace.success
            ? 'Aislamiento verificado: el tráfico quedó correctamente bloqueado'
            : `Fallo de seguridad: ${fromDev.name} logró alcanzar ${assertion.toTarget} cuando debía estar aislado`,
        });
        break;
      }
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    allPassed: passedCount === results.length && results.length > 0,
    passedCount,
    totalCount: results.length,
    results,
    traces,
    updatedTopology: workingTopo,
  };
}

/**
 * Evalúa aserciones ejecutando pruebas de alcance y reglas `plugin_assertion`
 * a través de los scripts TypeScript activos en el sandbox Web Worker.
 */
export async function evaluateAssertionsWithPlugins(
  topology: NetworkTopology,
  assertions: ValidationAssertion[],
  activeScripts: PluginScriptAsset[] = []
): Promise<EvaluationSummary> {
  if (activeScripts.length === 0) {
    return evaluateAssertions(topology, assertions);
  }

  let workingTopo = cloneTopology(topology);
  const results: AssertionResult[] = [];
  const traces: PacketTrace[] = [];

  for (const assertion of assertions) {
    if (assertion.type === 'reachability') {
      const fromDev = workingTopo.devices.find(
        (d) => d.name.toLowerCase() === assertion.fromDeviceName.toLowerCase()
      );
      if (!fromDev) {
        results.push({
          assertionId: assertion.id,
          description: assertion.description,
          passed: false,
          detail: `Equipo origen "${assertion.fromDeviceName}" no existe en la topología`,
        });
        continue;
      }

      const targetByName = workingTopo.devices.find(
        (d) => d.name.toLowerCase() === assertion.toTarget.toLowerCase()
      );
      const resolvedTarget = targetByName?.interfaces.find((i) => i.ip)?.ip || assertion.toTarget;

      const simResult =
        assertion.protocol === 'HTTPS'
          ? await runHttpSimulationWithPlugins(workingTopo, fromDev.id, resolvedTarget, activeScripts, {
              protocol: 'HTTPS',
            })
          : assertion.protocol === 'HTTP'
          ? await runHttpSimulationWithPlugins(workingTopo, fromDev.id, resolvedTarget, activeScripts, {
              protocol: 'HTTP',
            })
          : await runPingSimulationWithPlugins(workingTopo, fromDev.id, resolvedTarget, activeScripts);

      workingTopo = simResult.updatedTopology;
      traces.push(simResult.trace);

      const passed = simResult.trace.success === assertion.expected;
      results.push({
        assertionId: assertion.id,
        description: assertion.description,
        passed,
        detail: assertion.expected
          ? simResult.trace.success
            ? `Conectividad verificada: ${simResult.trace.summary}`
            : `Fallo esperado de conexión: ${simResult.trace.summary}`
          : !simResult.trace.success
          ? 'Aislamiento verificado: el tráfico quedó correctamente bloqueado'
          : `Fallo de seguridad: ${fromDev.name} logró alcanzar ${assertion.toTarget} cuando debía estar aislado`,
      });
      continue;
    }

    if (assertion.type === 'plugin_assertion') {
      let handled = false;
      let passed = false;
      let detail = `Ningún plugin activo evaluó la regla "${assertion.ruleId}".`;

      for (const script of activeScripts) {
        const res = await runPluginHookInWorker<PluginAssertionHookResult>(
          script,
          'onValidateAssertion',
          {
            assertion: { ruleId: assertion.ruleId, params: assertion.params || {} },
            topology: {
              devices: workingTopo.devices.map(serializeDeviceForPlugin),
              linksCount: workingTopo.links.length,
            },
          }
        );
        if (res.ok && res.result?.handled) {
          handled = true;
          passed = Boolean(res.result.passed);
          detail = res.result.detail || (passed ? 'Regla superada.' : 'Regla no cumplida.');
          break;
        }
      }

      results.push({
        assertionId: assertion.id,
        description: assertion.description,
        passed: handled && passed,
        detail,
      });
      continue;
    }

    // Resto de aserciones deterministas sobre la topología actualizada
    const single = evaluateAssertions(workingTopo, [assertion]);
    results.push(...single.results);
    traces.push(...single.traces);
    workingTopo = single.updatedTopology;
  }

  const passedCount = results.filter((r) => r.passed).length;
  return {
    allPassed: passedCount === results.length && results.length > 0,
    passedCount,
    totalCount: results.length,
    results,
    traces,
    updatedTopology: workingTopo,
  };
}
